import Anthropic from "@anthropic-ai/sdk";

/**
 * Model for every Claude call in the pipeline; override with CLAUDE_MODEL.
 * Sonnet 5.6 since 30 Dec: on 117 real bills it needed a person for 42, Haiku
 * 5.5 for 95, and it misread far fewer bill numbers.
 */
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-6";

/** Server-side refusal fallback exists for Opus / Sonnet / Fable, not Haiku 5.5. */
export const supportsServerFallback = (model: string) => /opus|sonnet|fable/.test(model);

/**
 * Server-side refusal fallback: if the model declines, the API re-runs the
 * request on a suitable fallback model inside the same call.
 */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | undefined;

/**
 * Lazily created so importing this module never throws when the key is missing.
 * With `apiKey` (a reviewer's own key) a separate client is made for that call.
 */
export function claude(apiKey?: string): Anthropic {
  if (apiKey) return new Anthropic({ apiKey });
  client ??= new Anthropic();
  return client;
}
