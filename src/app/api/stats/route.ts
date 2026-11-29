/** GET /api/stats — dashboard figures, decisions per day, top hold reasons. */
import { connection } from "next/server";
import { handle } from "@/server/http";
import { getStats } from "@/server/stats";

export async function GET() {
  await connection(); // live data: render at request time, never at build
  return handle(async () => Response.json(await getStats(), { headers: { "Cache-Control": "no-store" } }));
}
