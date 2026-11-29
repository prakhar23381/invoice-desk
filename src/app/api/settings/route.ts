/**
 * GET /api/settings — rule thresholds, the demo switch, and their defaults.
 * PUT /api/settings — { rules?: {...partial}, demo?: { useCachedExtraction } }
 * New values apply to runs started afterwards.
 */
import { z } from "zod";
import { connection } from "next/server";
import { handle } from "@/server/http";
import { getSettings, SETTINGS_DEFAULTS, updateSettings } from "@/server/settings";
import { DemoSettings, RuleSettings } from "@/lib/settings";
import { activeModel, activeProvider } from "@/lib/llm";

/** Which model the AI stages use right now (shown in the header's Help panel). */
const ai = () => ({ provider: activeProvider(), model: activeModel() });

export async function GET() {
  await connection(); // live data: render at request time, never at build
  return handle(async () => Response.json({ ...(await getSettings()), defaults: SETTINGS_DEFAULTS, ai: ai() }));
}

const Body = z.object({ rules: RuleSettings.partial().optional(), demo: DemoSettings.partial().optional() }).strict();

export async function PUT(req: Request) {
  return handle(async () => {
    const saved = await updateSettings(Body.parse(await req.json().catch(() => ({}))));
    return Response.json({ ...saved, defaults: SETTINGS_DEFAULTS, ai: ai() });
  });
}
