/**
 * The reviewer's own AI key (see src/server/ai-key.ts).
 *   GET    → { provider, hint, default }   never the key itself
 *   PUT    { provider, apiKey } → checks it with the provider, stores it encrypted in an httpOnly cookie
 *   DELETE → forgets it
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { activeModel, geminiModels } from "@/lib/llm";
import { CLAUDE_MODEL } from "@/lib/claude";
import { AI_KEY_COOKIE, cookieOptions, maskKey, sealKey, userKeyFrom, verifyKey } from "@/server/ai-key";
import { handle } from "@/server/http";
import { HttpError } from "@/server/runs";

/** What runs use when the reviewer has no key of their own. */
const serverDefault = () => ({
  provider: process.env.LLM_PROVIDER || "gemini",
  model: activeModel(),
  /** Models a reviewer's own key would be used with. */
  models: { claude: CLAUDE_MODEL, gemini: geminiModels()[0] },
});

export async function GET(req: Request) {
  return handle(async () => {
    const key = userKeyFrom(req);
    return NextResponse.json(
      { provider: key?.provider ?? null, hint: key ? maskKey(key.apiKey) : null, default: serverDefault() },
      { headers: { "cache-control": "no-store" } },
    );
  });
}

const Body = z.object({ provider: z.enum(["claude", "gemini"]), apiKey: z.string().trim().min(10).max(300) });

export async function PUT(req: Request) {
  return handle(async () => {
    const key = Body.parse(await req.json().catch(() => ({})));
    const problem = await verifyKey(key);
    if (problem) throw new HttpError(400, problem);
    const res = NextResponse.json({ provider: key.provider, hint: maskKey(key.apiKey), default: serverDefault() });
    res.cookies.set(AI_KEY_COOKIE, sealKey(key), cookieOptions());
    return res;
  });
}

export async function DELETE() {
  return handle(async () => {
    const res = NextResponse.json({ provider: null, hint: null, default: serverDefault() });
    res.cookies.set(AI_KEY_COOKIE, "", cookieOptions(0));
    return res;
  });
}
