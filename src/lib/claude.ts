import Anthropic from "@anthropic-ai/sdk";

/**
 * Model for every Claude call in the pipeline. Haiku 5.5 is the cheapest
 * current model (PLAN §12, 29 Nov); override with CLAUDE_MODEL.
 */
export const CLAUDE_MODEL = process.env.CLAUDE_MODEL || "claude-haiku-5-5";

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
