import Anthropic from "@anthropic-ai/sdk";

/** Single model for every Claude call in the pipeline. */
export const CLAUDE_MODEL = "claude-opus-5-5";

/**
 * Server-side refusal fallback: if the model declines, the API re-runs the
 * request on a suitable fallback model inside the same call.
 */
export const FALLBACK_BETA = "server-side-fallback-2026-07-01";

let client: Anthropic | undefined;

/** Lazily created so importing this module never throws when the key is missing. */
export function claude(): Anthropic {
  client ??= new Anthropic();
  return client;
}
