/**
 * One small interface for every model call in the pipeline, so the provider
 * can be switched with an env var without touching pipeline code:
 *   LLM_PROVIDER=gemini      Gemini API (GEMINI_API_KEY)
 *   LLM_PROVIDER=claude      Claude API (ANTHROPIC_API_KEY), model CLAUDE_MODEL
 *   LLM_PROVIDER=grok        xAI API (XAI_API_KEY), model GROK_MODEL. xAI takes
 *                            no PDFs, so pages are sent as PNG images, plus the
 *                            text layer when the PDF has one.
 *   LLM_PROVIDER=claude-cli  LOCAL ONLY: the `claude` CLI on this machine, signed
 *                            in with the developer's Claude subscription. For
 *                            testing before an API key exists; refuses to run
 *                            on Vercel.
 *
 * Every call returns JSON that is validated against a Zod schema before the
 * pipeline sees it.
 */
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { spawn } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CLAUDE_MODEL, FALLBACK_BETA, claude, supportsServerFallback } from "./claude";
import { userKey } from "./llm-context";

export type Provider = "gemini" | "claude" | "claude-cli" | "grok";
export type Effort = "low" | "medium" | "high";

export interface JsonRequest<T extends z.ZodType> {
  /** Instructions that stay the same across calls. */
  system: string;
  /** The task for this call. */
  prompt: string;
  /** Optional PDF, sent to the model as a document. */
  pdf?: Buffer;
  /** Shape the answer must have. */
  schema: T;
  /** How hard the model should think. */
  effort?: Effort;
  /**
   * Give up after this long overall, across retries and fallback models.
   * Free-tier models can return 503 "high demand" for minutes; callers that
   * have a fallback (e.g. a template explanation) should set a short budget.
   */
  budgetMs?: number;
}

export interface JsonResult<T> {
  data: T;
  provider: Provider;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  durationMs: number;
}

/**
 * Gemini models to try, in order. Free-tier models sometimes return 503
 * ("high demand"); when that happens the call moves to the next model.
 * Override with GEMINI_MODELS=a,b,c (read on every call, so the eval script
 * can compare models in one process).
 */
export const DEFAULT_GEMINI_MODELS = "gemini-3.6-flash,gemini-3.5-flash,gemini-3.8-flash";

export function geminiModels(): string[] {
  return (process.env.GEMINI_MODELS || DEFAULT_GEMINI_MODELS)
    .split(",")
    .map((m) => m.trim())
    .filter(Boolean);
}

/** Give up on a single model call after this long (PDF extraction can be slow). */
const GEMINI_TIMEOUT_MS = 90_000;
/** Overall limit for one generateJson call when the caller sets none. */
const DEFAULT_BUDGET_MS = 180_000;

/** The provider for this call: the reviewer's own key wins over the server default. */
export function activeProvider(): Provider {
  const own = userKey();
  if (own) return own.provider;
  const p = process.env.LLM_PROVIDER;
  return p === "claude" || p === "claude-cli" || p === "grok" ? p : "gemini";
}

export function activeModel(): string {
  const p = activeProvider();
  return p === "gemini" ? geminiModels()[0] : p === "grok" ? grokModel() : CLAUDE_MODEL;
}

export async function generateJson<T extends z.ZodType>(
  req: JsonRequest<T>,
): Promise<JsonResult<z.infer<T>>> {
  const provider = activeProvider();
  if (provider === "claude") return viaClaude(req);
  if (provider === "claude-cli") return viaClaudeCli(req);
  if (provider === "grok") return viaGrok(req);
  return viaGemini(req);
}

// ---------- Gemini ----------

let gemini: GoogleGenAI | undefined;

function geminiClient(): GoogleGenAI {
  const own = userKey();
  if (own) return new GoogleGenAI({ apiKey: own.apiKey, httpOptions: { timeout: GEMINI_TIMEOUT_MS } });
  if (!process.env.GEMINI_API_KEY) throw new Error(NO_KEY_MESSAGE);
  gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, httpOptions: { timeout: GEMINI_TIMEOUT_MS } });
  return gemini;
}

/** Shown on the run when the server has no key and the reviewer sent none. */
export const NO_KEY_MESSAGE =
  "No AI key is available for live reading. Add your own Claude or Gemini API key in Settings → Your AI key, or run one of the sample invoices (their AI readings are saved).";

const GEMINI_THINKING: Record<Effort, ThinkingLevel> = {
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

/** JSON Schema for Gemini's responseJsonSchema (it doesn't accept the $schema keyword). */
function toGeminiSchema(schema: z.ZodType): unknown {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

async function viaGemini<T extends z.ZodType>(
  req: JsonRequest<T>,
): Promise<JsonResult<z.infer<T>>> {
  const client = geminiClient();

  const parts = [
    ...(req.pdf
      ? [
          {
            inlineData: {
              mimeType: "application/pdf",
              data: req.pdf.toString("base64"),
            },
          },
        ]
      : []),
    { text: req.prompt },
  ];

  const started = Date.now();
  const deadline = started + (req.budgetMs ?? DEFAULT_BUDGET_MS);
  const { res, model } = await withModelFallback(deadline, (model, signal) =>
    client.models.generateContent({
      model,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: req.system,
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiSchema(req.schema),
        thinkingConfig: {
          thinkingLevel: GEMINI_THINKING[req.effort ?? "medium"],
        },
        abortSignal: signal,
      },
    }),
  );

  const text = res.text;
  if (!text)
    throw new Error(
      `Gemini returned no text (finish reason: ${res.candidates?.[0]?.finishReason ?? "unknown"})`,
    );

  return {
    data: req.schema.parse(JSON.parse(text)),
    provider: "gemini",
    model,
    inputTokens: res.usageMetadata?.promptTokenCount,
    outputTokens: res.usageMetadata?.candidatesTokenCount,
    durationMs: Date.now() - started,
  };
}

function isRetryable(err: unknown): boolean {
  if (err instanceof ApiError) return err.status === 429 || err.status >= 500;
  // Timeouts and dropped connections
  return (
    err instanceof Error &&
    (err.name === "TimeoutError" ||
      err.name === "AbortError" ||
      /timeout|timed out|abort|ECONNRESET|fetch failed/i.test(err.message))
  );
}

/**
 * Models that answered "quota exceeded", and until when to leave them alone.
 * Retrying those within seconds never works (per-minute limits reset after a
 * minute, daily ones the next day), so skipping them lets a call fail fast
 * instead of spending its whole budget on retries. Per server process.
 */
const quotaCooldown = new Map<string, number>();
const QUOTA_COOLDOWN_MS = 60_000;
const DAILY_QUOTA_COOLDOWN_MS = 60 * 60_000;

function quotaCooldownMs(err: unknown): number | null {
  if (!(err instanceof ApiError) || err.status !== 429) return null;
  if (!/quota/i.test(err.message)) return null; // plain rate limiting: retry normally
  return /PerDay/i.test(err.message) ? DAILY_QUOTA_COOLDOWN_MS : QUOTA_COOLDOWN_MS;
}

/**
 * Try each model in GEMINI_MODELS once; on a retryable error move to the next.
 * If every model fails, wait and go round again, until the deadline.
 */
/** Cooldowns are per key: one reviewer's spent quota mustn't block the server key. */
const cooldownKey = (model: string) => `${userKey()?.apiKey.slice(-8) ?? "server"}:${model}`;

async function withModelFallback<R>(
  deadline: number,
  call: (model: string, signal: AbortSignal) => Promise<R>,
): Promise<{ res: R; model: string }> {
  let lastErr: unknown = new Error("AI call budget exhausted before any attempt");
  for (let round = 0; ; round++) {
    const usable = geminiModels().filter((m) => (quotaCooldown.get(cooldownKey(m)) ?? 0) <= Date.now());
    if (!usable.length)
      throw new Error(`Every Gemini model is over its free-tier quota for now (last error: ${errText(lastErr)})`);
    for (const model of usable) {
      const remaining = deadline - Date.now();
      if (remaining < 1000) throw new Error(`AI call gave up after its time budget (last error: ${errText(lastErr)})`);
      try {
        return { res: await call(model, AbortSignal.timeout(Math.min(remaining, GEMINI_TIMEOUT_MS))), model };
      } catch (err) {
        if (!isRetryable(err)) throw err;
        lastErr = err;
        const cooldown = quotaCooldownMs(err);
        if (cooldown) quotaCooldown.set(cooldownKey(model), Date.now() + cooldown);
      }
    }
    if (geminiModels().every((m) => (quotaCooldown.get(cooldownKey(m)) ?? 0) > Date.now())) continue; // throws above
    const wait = Math.min(3000 * 2 ** round, deadline - Date.now() - 1000);
    if (wait <= 0) throw new Error(`AI call gave up after its time budget (last error: ${errText(lastErr)})`);
    await new Promise((r) => setTimeout(r, wait));
  }
}

function errText(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  const m = msg.match(/"message":"([^"]+)"/);
  return (m ? m[1] : msg).slice(0, 160);
}

// ---------- Claude ----------

async function viaClaude<T extends z.ZodType>(
  req: JsonRequest<T>,
): Promise<JsonResult<z.infer<T>>> {
  const own = userKey();
  if (!own && !process.env.ANTHROPIC_API_KEY) throw new Error(NO_KEY_MESSAGE);

  const started = Date.now();
  const res = await claude(own?.apiKey).beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    ...(supportsServerFallback(CLAUDE_MODEL) ? { betas: [FALLBACK_BETA], fallbacks: "default" as const } : {}),
    system: req.system,
    output_config: {
      effort: req.effort ?? "medium",
      format: betaZodOutputFormat(req.schema),
    },
    messages: [
      {
        role: "user",
        content: [
          ...(req.pdf
            ? [
                {
                  type: "document" as const,
                  source: {
                    type: "base64" as const,
                    media_type: "application/pdf" as const,
                    data: req.pdf.toString("base64"),
                  },
                },
              ]
            : []),
          { type: "text" as const, text: req.prompt },
        ],
      },
    ],
  });

  if (res.stop_reason === "refusal")
    throw new Error("Claude declined the request");
  if (!res.parsed_output)
    throw new Error(
      `Claude output did not match the schema (stop reason: ${res.stop_reason})`,
    );

  return {
    data: res.parsed_output as z.infer<T>,
    provider: "claude",
    model: res.model,
    inputTokens: res.usage.input_tokens,
    outputTokens: res.usage.output_tokens,
    durationMs: Date.now() - started,
  };
}

// ---------- Grok (xAI) ----------

export function grokModel(): string {
  return process.env.GROK_MODEL || "grok-4.6";
}

const GROK_TIMEOUT_MS = 90_000;
/** Render scale for page images: ~1.5× is ~110 dpi on A4, enough for small print. */
const GROK_RENDER_SCALE = 2;
const GROK_EFFORT: Record<Effort, string> = { low: "low", medium: "low", high: "high" };

/** PDF pages as PNG data URLs, plus the text layer (empty for scans). */
async function pdfForGrok(pdf: Buffer): Promise<{ images: string[]; text: string }> {
  const { extractText, getDocumentProxy, renderPageAsImage } = await import("unpdf");
  const doc = await getDocumentProxy(new Uint8Array(pdf));
  const { text } = await extractText(doc, { mergePages: true });
  const images: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    images.push(
      await renderPageAsImage(doc, i, {
        canvasImport: () => import("@napi-rs/canvas"),
        scale: GROK_RENDER_SCALE,
        toDataURL: true,
      }),
    );
  }
  return { images, text: text.trim() };
}

async function viaGrok<T extends z.ZodType>(req: JsonRequest<T>): Promise<JsonResult<z.infer<T>>> {
  if (!process.env.XAI_API_KEY) throw new Error("XAI_API_KEY is not set");
  const model = grokModel();
  const started = Date.now();
  const deadline = started + (req.budgetMs ?? DEFAULT_BUDGET_MS);

  const content: unknown[] = [];
  if (req.pdf) {
    const { images, text } = await pdfForGrok(req.pdf);
    for (const url of images) content.push({ type: "image_url", image_url: { url, detail: "high" } });
    content.push({
      type: "text",
      text: text
        ? `The images above are the pages of the invoice PDF. Its text layer, for exact characters (trust the images for layout):\n\n${text}`
        : "The images above are the pages of a scanned invoice PDF (no text layer).",
    });
  }
  content.push({ type: "text", text: req.prompt });

  const { $schema: _drop, ...schema } = z.toJSONSchema(req.schema) as Record<string, unknown>;
  void _drop;
  const body = JSON.stringify({
    model,
    messages: [
      { role: "system", content: req.system },
      { role: "user", content },
    ],
    response_format: { type: "json_schema", json_schema: { name: "answer", schema, strict: true } },
    ...(/reasoning|mini/.test(model) ? { reasoning_effort: GROK_EFFORT[req.effort ?? "medium"] } : {}),
  });

  let lastErr = "no attempt made";
  for (let attempt = 0; ; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining < 1000) throw new Error(`AI call gave up after its time budget (last error: ${lastErr})`);
    let res: Response;
    try {
      res = await fetch("https://api.x.ai/v1/chat/completions", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.XAI_API_KEY}` },
        body,
        signal: AbortSignal.timeout(Math.min(remaining, GROK_TIMEOUT_MS)),
      });
    } catch (err) {
      lastErr = errText(err);
      continue;
    }
    if (res.ok) {
      const json = (await res.json()) as {
        model?: string;
        choices?: { message?: { content?: string; refusal?: string }; finish_reason?: string }[];
        usage?: { prompt_tokens?: number; completion_tokens?: number };
      };
      const choice = json.choices?.[0];
      if (choice?.message?.refusal) throw new Error(`Grok declined the request: ${choice.message.refusal}`);
      const text = choice?.message?.content;
      if (!text) throw new Error(`Grok returned no text (finish reason: ${choice?.finish_reason ?? "unknown"})`);
      return {
        data: req.schema.parse(JSON.parse(text)),
        provider: "grok",
        model: json.model ?? model,
        inputTokens: json.usage?.prompt_tokens,
        outputTokens: json.usage?.completion_tokens,
        durationMs: Date.now() - started,
      };
    }
    lastErr = `${res.status} ${(await res.text()).slice(0, 200)}`;
    if (res.status !== 429 && res.status < 500) throw new Error(`xAI API error: ${lastErr}`);
    await new Promise((r) => setTimeout(r, Math.min(2000 * 2 ** attempt, Math.max(0, deadline - Date.now() - 1000))));
  }
}

// ---------- Claude via the local CLI (development only) ----------

/**
 * Runs one call through `claude -p` (Claude Code's headless mode), signed in
 * with the developer's own subscription. The PDF is written to a temp folder
 * and the model reads it with the Read tool; the answer comes back as
 * structured output validated against the schema.
 *
 * Local testing only: it needs the CLI installed and signed in, it uses the
 * developer's personal plan, and it is slower than the API (a few seconds of
 * CLI start-up per call). Production uses LLM_PROVIDER=claude with an API key.
 */
async function viaClaudeCli<T extends z.ZodType>(req: JsonRequest<T>): Promise<JsonResult<z.infer<T>>> {
  if (process.env.VERCEL)
    throw new Error("LLM_PROVIDER=claude-cli is for local testing only; use LLM_PROVIDER=claude with ANTHROPIC_API_KEY when deployed");

  const started = Date.now();
  const dir = await mkdtemp(join(tmpdir(), "invoice-desk-"));
  try {
    let prompt = req.prompt;
    if (req.pdf) {
      await writeFile(join(dir, "invoice.pdf"), req.pdf);
      prompt = `The document is the file ./invoice.pdf in the current folder. Read it with the Read tool (all pages), then answer.\n\n${req.prompt}`;
    }
    const args = [
      "-p",
      prompt,
      "--model",
      CLAUDE_MODEL,
      "--effort",
      req.effort ?? "medium",
      "--system-prompt",
      req.system,
      "--output-format",
      "json",
      "--json-schema",
      cliSchema(req.schema),
      "--tools",
      req.pdf ? "Read" : "",
      ...(req.pdf ? ["--allowedTools", "Read"] : []),
      "--setting-sources",
      "",
      "--strict-mcp-config",
      "--no-session-persistence",
    ];
    const out = await runCli(args, dir, req.budgetMs ?? DEFAULT_BUDGET_MS);
    const res = JSON.parse(out) as {
      is_error?: boolean;
      subtype?: string;
      result?: string;
      structured_output?: unknown;
      usage?: { input_tokens?: number; cache_read_input_tokens?: number; cache_creation_input_tokens?: number; output_tokens?: number };
    };
    if (res.is_error || res.subtype !== "success")
      throw new Error(`claude CLI call failed (${res.subtype ?? "error"}): ${String(res.result ?? "").slice(0, 200)}`);
    const u = res.usage ?? {};
    return {
      data: req.schema.parse(res.structured_output ?? JSON.parse(res.result ?? "null")),
      provider: "claude-cli",
      model: CLAUDE_MODEL,
      inputTokens: (u.input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0),
      outputTokens: u.output_tokens,
      durationMs: Date.now() - started,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** JSON Schema for --json-schema; the CLI's validator rejects Zod's draft-2020-12 "$schema" header. */
function cliSchema(schema: z.ZodType): string {
  const { $schema: _drop, ...rest } = z.toJSONSchema(schema) as Record<string, unknown>;
  void _drop;
  return JSON.stringify(rest);
}

function runCli(args: string[], cwd: string, timeoutMs: number): Promise<string> {
  return new Promise((resolve, reject) => {
    // Without ANTHROPIC_API_KEY the CLI uses its own sign-in (the subscription).
    const env = { ...process.env };
    delete env.ANTHROPIC_API_KEY;
    // Local-only provider: keep the bundler from tracing the whole project for this call.
    const child = spawn(/*turbopackIgnore: true*/ process.env.CLAUDE_CLI_PATH || "claude", args, { cwd, env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (d) => (stdout += d));
    child.stderr.on("data", (d) => (stderr += d));
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      reject(new Error(`claude CLI call gave up after ${Math.round(timeoutMs / 1000)} s`));
    }, timeoutMs);
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(new Error(`Could not start the claude CLI (${err.message}). Install Claude Code or set CLAUDE_CLI_PATH.`));
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (stdout.trim()) resolve(stdout);
      else reject(new Error(`claude CLI exited with code ${code}: ${stderr.slice(0, 300)}`));
    });
  });
}
