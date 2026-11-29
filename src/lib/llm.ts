/**
 * One small interface for every model call in the pipeline, so the provider
 * can be switched with an env var (LLM_PROVIDER=gemini | claude) without
 * touching pipeline code.
 *
 * Every call returns JSON that is validated against a Zod schema before the
 * pipeline sees it.
 */
import { ApiError, GoogleGenAI, ThinkingLevel } from "@google/genai";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import { CLAUDE_MODEL, FALLBACK_BETA, claude } from "./claude";

export type Provider = "gemini" | "claude";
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

export function activeProvider(): Provider {
  return process.env.LLM_PROVIDER === "claude" ? "claude" : "gemini";
}

export function activeModel(): string {
  return activeProvider() === "claude" ? CLAUDE_MODEL : geminiModels()[0];
}

export async function generateJson<T extends z.ZodType>(
  req: JsonRequest<T>,
): Promise<JsonResult<z.infer<T>>> {
  return activeProvider() === "claude" ? viaClaude(req) : viaGemini(req);
}

// ---------- Gemini ----------

let gemini: GoogleGenAI | undefined;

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
  if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set");
  gemini ??= new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { timeout: GEMINI_TIMEOUT_MS },
  });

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
    gemini!.models.generateContent({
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
 * Try each model in GEMINI_MODELS once; on a retryable error move to the next.
 * If every model fails, wait and go round again, until the deadline.
 */
async function withModelFallback<R>(
  deadline: number,
  call: (model: string, signal: AbortSignal) => Promise<R>,
): Promise<{ res: R; model: string }> {
  let lastErr: unknown = new Error("AI call budget exhausted before any attempt");
  for (let round = 0; ; round++) {
    for (const model of geminiModels()) {
      const remaining = deadline - Date.now();
      if (remaining < 1000) throw new Error(`AI call gave up after its time budget (last error: ${errText(lastErr)})`);
      try {
        return { res: await call(model, AbortSignal.timeout(Math.min(remaining, GEMINI_TIMEOUT_MS))), model };
      } catch (err) {
        if (!isRetryable(err)) throw err;
        lastErr = err;
      }
    }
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
  if (!process.env.ANTHROPIC_API_KEY)
    throw new Error("ANTHROPIC_API_KEY is not set");

  const started = Date.now();
  const res = await claude().beta.messages.parse({
    model: CLAUDE_MODEL,
    max_tokens: 16000,
    betas: [FALLBACK_BETA],
    fallbacks: "default",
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
