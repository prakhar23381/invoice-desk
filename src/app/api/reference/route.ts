/** GET /api/reference — vendors, purchase orders (with billed so far) and goods receipts. Read-only. */
import { connection } from "next/server";
import { handle } from "@/server/http";
import { getReferenceView } from "@/server/reference-view";

export async function GET() {
  await connection(); // live data: render at request time, never at build
  return handle(async () => Response.json(await getReferenceView(), { headers: { "Cache-Control": "no-store" } }));
}
