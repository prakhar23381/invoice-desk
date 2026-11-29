/** GET /api/runs/:id — the run, its nine steps, rule results and reviews. Polled by the live view. */
import { assertUuid, handle } from "@/server/http";
import { getRun, HttpError } from "@/server/runs";

export async function GET(_req: Request, ctx: RouteContext<"/api/runs/[id]">) {
  return handle(async () => {
    const { id } = await ctx.params;
    assertUuid(id);
    const run = await getRun(id);
    if (!run) throw new HttpError(404, "Run not found.");
    return Response.json(run, { headers: { "Cache-Control": "no-store" } });
  });
}
