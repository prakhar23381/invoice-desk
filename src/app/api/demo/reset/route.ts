/**
 * POST /api/demo/reset — back to the demo starting state: reference data and
 * history reseeded, all runs deleted, settings back to defaults. Saved
 * extractions are kept (demo safety).
 */
import { seedDemoData } from "@/db/seed";
import { handle } from "@/server/http";

export const maxDuration = 60;

export async function POST() {
  return handle(async () => Response.json({ ok: true, seeded: await seedDemoData() }));
}
