/**
 * POST /api/runs/:id/review
 *   { "action": "approve" | "reject" | "relink_po", "note": "...", "poId"?: uuid, "reviewer"?: string }
 * The automatic decision stays on record; this sets the final decision.
 */
import { z } from "zod";
import { assertUuid, handle } from "@/server/http";
import { reviewRun } from "@/server/runs";

const Body = z.object({
  action: z.enum(["approve", "reject", "relink_po"]),
  note: z.string().trim().min(3, "A note is required: say why.").max(2000),
  poId: z.uuid().optional(),
  reviewer: z.string().max(80).optional(),
});

export async function POST(req: Request, ctx: RouteContext<"/api/runs/[id]/review">) {
  return handle(async () => {
    const { id } = await ctx.params;
    assertUuid(id);
    const run = await reviewRun(id, Body.parse(await req.json().catch(() => ({}))));
    return Response.json(run);
  });
}
