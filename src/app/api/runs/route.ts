/**
 * POST /api/runs — start a run.
 *   multipart/form-data: file=<pdf>, or up to 10 file=<photo> of one bill in page order, [useCache=true|false]
 *   application/json:    { "sampleId": "HP-1", "useCache"?: boolean }
 *   If the reviewer saved their own AI key (encrypted cookie, see server/ai-key),
 *   the run uses it; otherwise the server's default model.
 * Returns 202 { id } at once; the pipeline runs after the response.
 *
 * GET /api/runs?status=&decision=&needsReview=1&limit= — newest first.
 */
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";
import { handle } from "@/server/http";
import { createRun, executeRun, failStaleRuns, HttpError, listRuns } from "@/server/runs";
import { prepareUpload } from "@/server/upload";
import { readSample } from "@/server/samples";
import { inArray, count } from "drizzle-orm";
import { withUserKey } from "@/lib/llm-context";
import { userKeyFrom } from "@/server/ai-key";

export const maxDuration = 300; // keep in sync with RUN_MAX_DURATION_S

/** The free-tier model can't take many at once; extra uploads wait for a slot. */
const MAX_ACTIVE_RUNS = 3;

const SampleBody = z.object({ sampleId: z.string().min(1), useCache: z.boolean().optional() });

export async function POST(req: Request) {
  return handle(async () => {
    await failStaleRuns();
    const [{ active }] = await db()
      .select({ active: count() })
      .from(schema.runs)
      .where(inArray(schema.runs.status, ["queued", "running"]));
    if (active >= MAX_ACTIVE_RUNS)
      throw new HttpError(429, `${active} invoices are already being processed. Try again when one finishes.`);

    let input: Parameters<typeof createRun>[0];
    const type = req.headers.get("content-type") ?? "";
    if (type.includes("multipart/form-data")) {
      const form = await req.formData();
      const files = form.getAll("file").filter((f) => f instanceof File);
      const upload = await prepareUpload(await Promise.all(files.map(async (f) => ({ file: Buffer.from(await f.arrayBuffer()), name: f.name }))));
      const useCache = form.get("useCache");
      input = {
        ...upload,
        source: "upload",
        allowCachedExtraction: useCache === null ? undefined : useCache === "true",
      };
    } else {
      const body = SampleBody.parse(await req.json().catch(() => ({})));
      const sample = await readSample(body.sampleId);
      input = { ...sample, source: "sample", sampleId: body.sampleId, allowCachedExtraction: body.useCache };
    }

    const { id } = await createRun(input);
    const key = userKeyFrom(req);
    after(() => withUserKey(key, () => executeRun(id, input.file)));
    return Response.json({ id }, { status: 202, headers: { Location: `/api/runs/${id}` } });
  });
}

const ListQuery = z.object({
  status: z.enum(["queued", "running", "done", "failed"]).optional(),
  decision: z.enum(["approve", "hold", "reject"]).optional(),
  needsReview: z.enum(["1", "true"]).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
});

export async function GET(req: Request) {
  return handle(async () => {
    const q = ListQuery.parse(Object.fromEntries(new URL(req.url).searchParams));
    const runs = await listRuns({ ...q, needsReview: !!q.needsReview });
    return Response.json({ runs });
  });
}
