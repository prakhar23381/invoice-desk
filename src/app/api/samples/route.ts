/** GET /api/samples — the bundled demo invoices a visitor can run. */
import { listSamples } from "@/server/samples";

export async function GET() {
  return Response.json({ samples: listSamples() });
}
