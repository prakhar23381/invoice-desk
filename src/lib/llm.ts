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
}

export interface JsonResult<T> {
  data: T;
  provider: Provider;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  durationMs: number;
}

export const GEMINI_MODEL = process.env.GEMINI_MODEL ?? "gemini-3.8-flash";

export function activeProvider(): Provider {
  return process.env.LLM_PROVIDER === "claude" ? "claude" : "gemini";
}

export function activeModel(): string {
  return activeProvider() === "claude" ? CLAUDE_MODEL : GEMINI_MODEL;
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
  gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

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
  const res = await withRetry(() =>
    gemini!.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts }],
      config: {
        systemInstruction: req.system,
        responseMimeType: "application/json",
        responseJsonSchema: toGeminiSchema(req.schema),
        thinkingConfig: {
          thinkingLevel: GEMINI_THINKING[req.effort ?? "medium"],
        },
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
    model: GEMINI_MODEL,
    inputTokens: res.usageMetadata?.promptTokenCount,
    outputTokens: res.usageMetadata?.candidatesTokenCount,
    durationMs: Date.now() - started,
  };
}

/** Free-tier limits are tight: retry rate-limit and server errors with backoff. */
async function withRetry<R>(fn: () => Promise<R>, attempts = 4): Promise<R> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const retryable =
        err instanceof ApiError && (err.status === 429 || err.status >= 500);
      if (!retryable || i >= attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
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
