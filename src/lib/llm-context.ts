/**
 * "Bring your own key": a reviewer can add their own Claude or Gemini API key.
 * It is stored encrypted in an httpOnly cookie (src/server/ai-key.ts); when a
 * run starts, the server decrypts it and holds it in memory for that run only,
 * through AsyncLocalStorage, so the pipeline code doesn't need to pass it
 * around. It is never written to the database, the run record or the logs.
 */
import { AsyncLocalStorage } from "node:async_hooks";

export type UserKeyProvider = "claude" | "gemini";
export interface UserKey {
  provider: UserKeyProvider;
  apiKey: string;
}

const store = new AsyncLocalStorage<UserKey>();

/** The key the current run was started with, if any. */
export function userKey(): UserKey | undefined {
  return store.getStore();
}

/** Runs `fn` with the user's key (when given) available to every model call inside it. */
export function withUserKey<R>(key: UserKey | undefined, fn: () => R): R {
  return key ? store.run(key, fn) : fn();
}
