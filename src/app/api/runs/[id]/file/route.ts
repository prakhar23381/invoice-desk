/** GET /api/runs/:id/file — the invoice PDF, streamed from the private Blob store. */
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { assertUuid, handle } from "@/server/http";
import { HttpError, readRunFile } from "@/server/runs";

export async function GET(_req: Request, ctx: RouteContext<"/api/runs/[id]/file">) {
  return handle(async () => {
    const { id } = await ctx.params;
    assertUuid(id);
    const [run] = await db()
      .select({ fileUrl: schema.runs.fileUrl, fileName: schema.runs.fileName })
      .from(schema.runs)
      .where(eq(schema.runs.id, id));
    if (!run?.fileUrl) throw new HttpError(404, "No file for this run.");
    const { stream, size } = await readRunFile(run.fileUrl);
    return new Response(stream, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `inline; filename="${run.fileName.replace(/"/g, "")}"`,
        "Cache-Control": "private, max-age=3600",
        ...(size ? { "Content-Length": String(size) } : {}),
      },
    });
  });
}
