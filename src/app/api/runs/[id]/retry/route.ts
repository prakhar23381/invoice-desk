/** POST /api/runs/:id/retry — run a failed run again on the same file. */
import { after } from "next/server";
import { assertUuid, handle } from "@/server/http";
import { executeRun, resetForRetry } from "@/server/runs";

export const maxDuration = 300;

export async function POST(_req: Request, ctx: RouteContext<"/api/runs/[id]/retry">) {
  return handle(async () => {
    const { id } = await ctx.params;
    assertUuid(id);
    await resetForRetry(id);
    after(() => executeRun(id));
    return Response.json({ id }, { status: 202 });
  });
}
