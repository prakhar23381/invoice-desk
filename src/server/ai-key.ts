/**
 * The reviewer's own AI key, kept out of reach of the page.
 *
 * PUT /api/ai-key checks the key with its provider, encrypts it (AES-256-GCM)
 * and stores it in an httpOnly, SameSite=Strict cookie scoped to /api. Page
 * JavaScript can't read the cookie, other sites can't make the browser send it,
 * and the API never returns the key (only a masked hint). The server decrypts
 * it when a run starts and holds it in memory for that run (llm-context.ts). It
 * is never written to the database or logged.
 *
 * Encryption secret: AI_KEY_SECRET, or a value derived from DATABASE_URL (also
 * server-only) when that isn't set.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import type { UserKey, UserKeyProvider } from "../lib/llm-context";

export const AI_KEY_COOKIE = "ai_key";
const MAX_AGE_S = 7 * 24 * 60 * 60;

function secret(): Buffer {
  const s = process.env.AI_KEY_SECRET || process.env.DATABASE_URL;
  if (!s) throw new Error("Set AI_KEY_SECRET to store reviewer keys.");
  return createHash("sha256").update(`invoice-desk:ai-key:${s}`).digest();
}

export function sealKey(key: UserKey): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", secret(), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify(key), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

export function openKey(sealed: string): UserKey | undefined {
  try {
    const b = Buffer.from(sealed, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", secret(), b.subarray(0, 12));
    decipher.setAuthTag(b.subarray(12, 28));
    const v = JSON.parse(Buffer.concat([decipher.update(b.subarray(28)), decipher.final()]).toString("utf8"));
    return isProvider(v?.provider) && typeof v.apiKey === "string" && v.apiKey ? { provider: v.provider, apiKey: v.apiKey } : undefined;
  } catch {
    return undefined; // tampered, from an old secret, or not ours
  }
}

export const isProvider = (p: unknown): p is UserKeyProvider => p === "claude" || p === "gemini";

/** The reviewer's key from the request's cookie, if they saved one. */
export function userKeyFrom(req: Request): UserKey | undefined {
  const raw = req.headers
    .get("cookie")
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${AI_KEY_COOKIE}=`))
    ?.slice(AI_KEY_COOKIE.length + 1);
  return raw ? openKey(decodeURIComponent(raw)) : undefined;
}

export const cookieOptions = (maxAge = MAX_AGE_S) =>
  ({
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/api",
    maxAge,
  }) as const;

/** "sk-ant…a1b2": enough to recognise the key, not to use it. */
export function maskKey(apiKey: string): string {
  return apiKey.length > 12 ? `${apiKey.slice(0, 6)}…${apiKey.slice(-4)}` : "••••";
}

/**
 * Checks the key with its provider (a model listing: free, no tokens used).
 * Returns null when it works, or a message to show.
 */
export async function verifyKey({ provider, apiKey }: UserKey): Promise<string | null> {
  const name = provider === "claude" ? "Anthropic" : "Google";
  try {
    const res =
      provider === "claude"
        ? await fetch("https://api.anthropic.com/v1/models?limit=1", {
            headers: { "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
            signal: AbortSignal.timeout(10_000),
          })
        : await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", {
            headers: { "x-goog-api-key": apiKey },
            signal: AbortSignal.timeout(10_000),
          });
    if (res.ok) return null;
    if ([400, 401, 403].includes(res.status)) return `${name} rejected this key. Check it was copied in full and is a ${provider === "claude" ? "Claude" : "Gemini"} API key.`;
    return `${name} couldn't check the key right now (${res.status}). Try again in a minute.`;
  } catch {
    return `Couldn't reach ${name} to check the key. Try again in a minute.`;
  }
}
