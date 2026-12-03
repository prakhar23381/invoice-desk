"use client";
/**
 * The reviewer's own AI key, as the page sees it: only which provider and a
 * masked hint. The key itself goes to the server once (PUT /api/ai-key) and
 * lives in an encrypted httpOnly cookie this code can't read. See
 * src/server/ai-key.ts.
 */
import { useEffect } from "react";
import { api, usePoll } from "./api";

export type AiKeyProvider = "claude" | "gemini";
export interface AiKeyStatus {
  provider: AiKeyProvider | null;
  hint: string | null;
  /** What runs use without a key of your own. */
  default: { provider: string; model: string; models: { claude: string; gemini: string } };
}

const CHANGE_EVENT = "invoice-desk:ai-key-change";

/** Current status; null while loading. Every user of the hook updates after a save or removal. */
export function useAiKeyStatus(): AiKeyStatus | null {
  const { data, refresh } = usePoll<AiKeyStatus>("/api/ai-key", 10 * 60_000);
  useEffect(() => {
    const onChange = () => void refresh();
    window.addEventListener(CHANGE_EVENT, onChange);
    return () => window.removeEventListener(CHANGE_EVENT, onChange);
  }, [refresh]);
  return data;
}

/** Sends the key to the server, which checks it with the provider and stores it encrypted. Throws with a readable message. */
export async function saveAiKey(provider: AiKeyProvider, apiKey: string): Promise<AiKeyStatus> {
  const status = await api<AiKeyStatus>("/api/ai-key", { method: "PUT", body: JSON.stringify({ provider, apiKey }) });
  window.dispatchEvent(new Event(CHANGE_EVENT));
  return status;
}

export async function clearAiKey(): Promise<void> {
  await api("/api/ai-key", { method: "DELETE" });
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export const providerName = (p: string) => (p === "claude" ? "Claude" : p === "gemini" ? "Gemini" : p);
