/**
 * Runs: create one from an upload or a sample, execute the pipeline while
 * saving each step as it finishes, read it back for the live view, and record
 * human reviews.
 *
 * A run's automatic decision (`runs.decision`) is never changed afterwards.
 * Reviews set `runs.final_decision` and are kept in `review_actions`.
 */
import { get, put } from "@vercel/blob";
import { and, asc, desc, eq, inArray, lt, or, sql, type SQL } from "drizzle-orm";
import { db, schema } from "../db";
import { normaliseInvoiceNumber } from "../lib/invoice-number";
import type { Extraction } from "../pipeline/extraction";
import { dbExtractionCache, loadReferenceData } from "../pipeline/reference";
import { runPipeline, StageError } from "../pipeline/run";
import { decide } from "../pipeline/stages/decide";
import { poMatch } from "../pipeline/stages/po-match";
import { parseIsoDate } from "../pipeline/stages/common";
import { STAGES, type Decision, type RuleOutcome, type RunResult, type Stage, type StepRecord } from "../pipeline/types";
import { getSettings } from "./settings";

/** Vercel function limit for the routes that execute runs (seconds). */
export const RUN_MAX_DURATION_S = 300;
/** A run still "running" after this long was cut off by the platform. */
const STALE_AFTER_MS = (RUN_MAX_DURATION_S + 30) * 1000;

export const MAX_FILE_BYTES = 4 * 1024 * 1024;

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

// ---------- create ----------

export interface CreateRunInput {
  file: Buffer;
  fileName: string;
  source: "upload" | "sample";
  sampleId?: string;
  /** Override the demo setting for this run (true = may reuse a saved extraction). */
  allowCachedExtraction?: boolean;
}

/** Checks the upload is a PDF we can take. Throws HttpError otherwise. */
export function validatePdf(file: Buffer, fileName: string) {
  if (file.length === 0) throw new HttpError(400, "The file is empty.");
  if (file.length > MAX_FILE_BYTES)
    throw new HttpError(413, `The file is ${(file.length / 1024 / 1024).toFixed(1)} MB; the limit is 4 MB.`);
  if (file.subarray(0, 5).toString("latin1") !== "%PDF-")
    throw new HttpError(415, `${fileName} is not a PDF. Upload the invoice as a PDF file.`);
}

export async function createRun(input: CreateRunInput): Promise<{ id: string }> {
  const d = db();
  const allow = input.allowCachedExtraction ?? (await getSettings()).demo.useCachedExtraction;
  const [run] = await d
    .insert(schema.runs)
    .values({
      source: input.source,
      sampleId: input.sampleId ?? null,
      fileName: input.fileName,
      fileSize: input.file.length,
      allowCachedExtraction: allow,
      status: "queued",
    })
    .returning({ id: schema.runs.id });

  // Every stage starts as a pending row, so the live view can show all nine at once.
  await d.insert(schema.runSteps).values(STAGES.map((stage, i) => ({ runId: run.id, stage, position: i + 1, status: "pending" as const })));

  const blob = await put(`runs/${run.id}/${safeName(input.fileName)}`, input.file, {
    access: "private",
    contentType: "application/pdf",
  });
  await d.update(schema.runs).set({ fileUrl: blob.url }).where(eq(schema.runs.id, run.id));
  return run;
}

const safeName = (name: string) => name.replace(/[^\w.\-]+/g, "_").slice(-120) || "invoice.pdf";

export async function readRunFile(fileUrl: string): Promise<{ stream: ReadableStream<Uint8Array>; size: number | null }> {
  const res = await get(fileUrl, { access: "private" });
  if (!res || res.statusCode !== 200) throw new HttpError(404, "The invoice file is no longer stored.");
  return { stream: res.stream, size: res.blob.size };
}

// ---------- execute ----------

/**
 * Runs the pipeline for a queued (or retried) run. Never throws: failures are
 * saved on the run. Called from `after()` so the upload request returns first.
 */
export async function executeRun(runId: string, file?: Buffer): Promise<void> {
  const d = db();
  const [run] = await d.select().from(schema.runs).where(eq(schema.runs.id, runId));
  if (!run) return;

  const startedAt = new Date();
  await d.update(schema.runs).set({ status: "running", startedAt, error: null }).where(eq(schema.runs.id, runId));

  const setStep = async (stage: Stage, values: Partial<typeof schema.runSteps.$inferInsert>) => {
    await d
      .update(schema.runSteps)
      .set(values)
      .where(and(eq(schema.runSteps.runId, runId), eq(schema.runSteps.stage, stage)));
  };

  try {
    if (!file) {
      if (!run.fileUrl) throw new Error("The run has no stored file.");
      const { stream } = await readRunFile(run.fileUrl);
      file = Buffer.from(await new Response(stream).arrayBuffer());
    }
    const [reference, settings] = await Promise.all([loadReferenceData(), getSettings()]);

    const result = await runPipeline(
      { file, fileName: run.fileName },
      { reference, settings: settings.rules, cache: dbExtractionCache, forceFresh: !run.allowCachedExtraction },
      {
        onStepStart: (stage) => setStep(stage, { status: "running", startedAt: new Date() }),
        onStepDone: (step) => setStep(step.stage, stepColumns(step)),
      },
    );
    await saveResult(runId, result, startedAt);
  } catch (err) {
    const message =
      err instanceof StageError
        ? `${err.message}`
        : err instanceof Error
          ? err.message
          : String(err);
    await d
      .update(schema.runs)
      .set({ status: "failed", error: message, finishedAt: new Date(), durationMs: Date.now() - startedAt.getTime() })
      .where(eq(schema.runs.id, runId));
    // Stages that never ran are shown as skipped rather than pending forever.
    await d
      .update(schema.runSteps)
      .set({ status: "skipped", headline: "Not run: an earlier stage failed" })
      .where(and(eq(schema.runSteps.runId, runId), inArray(schema.runSteps.status, ["pending", "running"])));
  }
}

function stepColumns(step: StepRecord): Partial<typeof schema.runSteps.$inferInsert> {
  return {
    status: step.status,
    headline: step.headline,
    outputJson: step.output ?? null,
    warnings: step.warnings,
    rules: step.rules,
    ai: step.ai ?? null,
    startedAt: step.startedAt,
    finishedAt: step.finishedAt,
    durationMs: step.durationMs,
  };
}

const INVOICE_STATUS = { approve: "approved", hold: "held", reject: "rejected" } as const;

async function saveResult(runId: string, r: RunResult, startedAt: Date) {
  const d = db();
  const ex = r.extraction;
  const extractStep = r.steps.find((s) => s.stage === "extract");

  await d
    .update(schema.runs)
    .set({
      status: "done",
      fileHash: r.fileHash,
      decision: r.decision,
      decisionReasons: r.reasons,
      route: r.route,
      vendorId: r.vendorId,
      vendorName: r.vendorName ?? ex?.vendorName ?? null,
      poId: r.matchedPo?.id ?? null,
      poNumber: r.matchedPo?.poNumber ?? null,
      poMatchMethod: r.matchedPo?.method ?? null,
      poCandidates: r.poCandidates,
      invoiceNumber: ex?.invoiceNumber ?? null,
      invoiceDate: ex?.invoiceDate ?? null,
      invoiceTotal: ex?.total != null ? ex.total.toFixed(2) : null,
      currency: ex?.currency ?? null,
      summary: r.summary,
      reviewerQuestion: r.reviewerQuestion,
      vendorEmail: r.vendorEmail,
      usedCachedExtraction: !!extractStep?.ai?.cached,
      model: extractStep?.ai?.cached ? null : (extractStep?.ai?.model ?? null),
      inputTokens: r.tokens.input,
      outputTokens: r.tokens.output,
      costUsd: "0", // Gemini free tier; see PLAN §6
      durationMs: Date.now() - startedAt.getTime(),
      finishedAt: new Date(),
    })
    .where(eq(schema.runs.id, runId));

  const ruleRows = r.steps.flatMap((s) =>
    s.rules.map((rule) => ({
      runId,
      stage: s.stage,
      code: rule.code,
      result: rule.result,
      action: rule.action,
      message: rule.message,
      evidenceJson: rule.evidence ?? null,
    })),
  );
  if (ruleRows.length) await d.insert(schema.ruleResults).values(ruleRows);

  // The invoice joins the history later runs check against (duplicates, billed so far).
  if (ex?.isInvoice) {
    await d.insert(schema.invoices).values({
      runId,
      vendorId: r.vendorId,
      poId: r.matchedPo?.id ?? null,
      poReference: ex.poReference,
      invoiceNumber: ex.invoiceNumber,
      invoiceNumberNorm: ex.invoiceNumber ? normaliseInvoiceNumber(ex.invoiceNumber) : null,
      invoiceDate: parseIsoDate(ex.invoiceDate),
      dueDate: parseIsoDate(ex.dueDate),
      currency: ex.currency ?? "INR",
      subtotal: ex.subtotal?.toFixed(2) ?? null,
      tax: ex.taxTotal?.toFixed(2) ?? null,
      total: ex.total?.toFixed(2) ?? null,
      fileHash: r.fileHash,
      extractedJson: ex,
      status: INVOICE_STATUS[r.decision],
    });
  }
}

/** Re-runs a failed run on the same file (e.g. after the model was unavailable). */
export async function resetForRetry(runId: string) {
  const d = db();
  const [run] = await d.select().from(schema.runs).where(eq(schema.runs.id, runId));
  if (!run) throw new HttpError(404, "Run not found.");
  if (run.status !== "failed") throw new HttpError(409, `Only failed runs can be retried; this one is ${run.status}.`);
  await d.delete(schema.ruleResults).where(eq(schema.ruleResults.runId, runId));
  await d
    .update(schema.runSteps)
    .set({ status: "pending", headline: null, outputJson: null, warnings: [], rules: [], ai: null, startedAt: null, finishedAt: null, durationMs: null })
    .where(eq(schema.runSteps.runId, runId));
  await d.update(schema.runs).set({ status: "queued", error: null, finishedAt: null, startedAt: new Date() }).where(eq(schema.runs.id, runId));
}

// ---------- read ----------

/** A queued run whose background job never started (server restarted, deploy) after this long. */
const QUEUED_STALE_MS = 2 * 60 * 1000;

/**
 * Marks runs that will never finish as failed, so they don't spin forever and
 * can be retried: running past the function limit, or queued but never started.
 */
export async function failStaleRuns() {
  const now = Date.now();
  const r = schema.runs;
  const stale = await db()
    .update(r)
    .set({
      status: "failed",
      error: sql`case when ${r.status} = 'running' then ${`Timed out: the run did not finish within ${RUN_MAX_DURATION_S} seconds.`} else 'The run never started (the server restarted). Retry it.' end`,
      finishedAt: new Date(),
    })
    .where(
      or(
        and(eq(r.status, "running"), lt(r.startedAt, new Date(now - STALE_AFTER_MS))),
        and(eq(r.status, "queued"), lt(sql`coalesce(${r.startedAt}, ${r.createdAt})`, new Date(now - QUEUED_STALE_MS))),
      ),
    )
    .returning({ id: r.id });
  if (stale.length)
    await db()
      .update(schema.runSteps)
      .set({ status: "skipped", headline: "Not run: the run did not finish" })
      .where(and(inArray(schema.runSteps.runId, stale.map((s) => s.id)), inArray(schema.runSteps.status, ["pending", "running"])));
}

export async function getRun(runId: string) {
  const d = db();
  await failStaleRuns();
  const [run] = await d.select().from(schema.runs).where(eq(schema.runs.id, runId));
  if (!run) return null;
  const [steps, rules, reviews] = await Promise.all([
    d.select().from(schema.runSteps).where(eq(schema.runSteps.runId, runId)).orderBy(asc(schema.runSteps.position)),
    d.select().from(schema.ruleResults).where(eq(schema.ruleResults.runId, runId)),
    d.select().from(schema.reviewActions).where(eq(schema.reviewActions.runId, runId)).orderBy(asc(schema.reviewActions.createdAt)),
  ]);
  return {
    ...run,
    fileUrl: undefined, // private blob URL; the PDF is served by /api/runs/:id/file
    hasFile: !!run.fileUrl,
    invoiceTotal: run.invoiceTotal === null ? null : Number(run.invoiceTotal),
    steps: steps.map((s) => ({ ...s, inputJson: undefined })),
    rules,
    reviews,
  };
}
export type RunDetail = NonNullable<Awaited<ReturnType<typeof getRun>>>;

export interface ListRunsQuery {
  status?: "queued" | "running" | "done" | "failed";
  decision?: Decision;
  /** Held runs nobody has reviewed yet (the review queue). */
  needsReview?: boolean;
  limit?: number;
}

export async function listRuns(q: ListRunsQuery = {}) {
  await failStaleRuns();
  const r = schema.runs;
  const where: SQL[] = [];
  if (q.status) where.push(eq(r.status, q.status));
  if (q.decision) where.push(eq(r.decision, q.decision));
  const rows = await db()
    .select({
      id: r.id,
      source: r.source,
      sampleId: r.sampleId,
      fileName: r.fileName,
      status: r.status,
      decision: r.decision,
      finalDecision: r.finalDecision,
      decisionReasons: r.decisionReasons,
      route: r.route,
      vendorName: r.vendorName,
      invoiceNumber: r.invoiceNumber,
      invoiceDate: r.invoiceDate,
      invoiceTotal: r.invoiceTotal,
      poNumber: r.poNumber,
      reviewerQuestion: r.reviewerQuestion,
      poCandidates: r.poCandidates,
      summary: r.summary,
      finalDecisionAt: r.reviewedAt,
      usedCachedExtraction: r.usedCachedExtraction,
      durationMs: r.durationMs,
      error: r.error,
      createdAt: r.createdAt,
      reviewedAt: r.reviewedAt,
    })
    .from(r)
    .where(where.length ? and(...where) : undefined)
    .orderBy(desc(r.createdAt))
    .limit(Math.min(q.limit ?? 100, 500));
  return rows
    .filter((x) => !q.needsReview || (x.decision === "hold" && !x.finalDecision))
    .map((x) => ({ ...x, invoiceTotal: x.invoiceTotal === null ? null : Number(x.invoiceTotal) }));
}

// ---------- review ----------

export interface ReviewInput {
  action: "approve" | "reject" | "relink_po";
  note: string;
  poId?: string;
  reviewer?: string;
}

/**
 * Records a reviewer's decision.
 *
 * - approve / reject: sets the final decision.
 * - relink_po: re-runs the PO checks (price, quantity received, billed so far,
 *   duplicates) against the chosen PO and decides again. The reviewer has
 *   confirmed the PO, so a clean re-check approves; anything else stays held
 *   for an explicit approve or reject.
 */
export async function reviewRun(runId: string, input: ReviewInput) {
  const d = db();
  if (input.note.trim().length < 3) throw new HttpError(400, "A note is required: say why.");
  const [[run], [invoice]] = await Promise.all([
    d.select().from(schema.runs).where(eq(schema.runs.id, runId)),
    d.select().from(schema.invoices).where(eq(schema.invoices.runId, runId)),
  ]);
  if (!run) throw new HttpError(404, "Run not found.");
  if (run.status !== "done" || !run.decision) throw new HttpError(409, "Only finished runs can be reviewed.");

  const fromDecision = run.finalDecision ?? run.decision;
  let toDecision: Decision;
  let details: Record<string, unknown> | null = null;
  const runUpdate: Partial<typeof schema.runs.$inferInsert> = {};

  if (input.action === "relink_po") {
    if (!input.poId) throw new HttpError(400, "Choose the PO to link.");
    if (!invoice || !run.vendorId) throw new HttpError(409, "This run has no matched vendor, so a PO cannot be linked.");
    const recheck = await recheckWithPo(runId, invoice.id, invoice.extractedJson as Extraction, run.vendorId, input.poId);
    toDecision = recheck.decision;
    details = recheck;
    Object.assign(runUpdate, { poId: input.poId, poNumber: recheck.poNumber, poMatchMethod: "manual" });
  } else {
    toDecision = input.action;
  }

  const status = toDecision === "reject" ? "rejected" : toDecision === "hold" ? "held" : run.decision === "approve" ? "approved" : "overridden";
  // Independent writes, sent together (each is a round trip to the database).
  await Promise.all([
    d.insert(schema.reviewActions).values({
      runId,
      reviewer: input.reviewer?.trim() || "AP reviewer",
      action: input.action,
      fromDecision,
      toDecision,
      poId: input.poId ?? null,
      note: input.note.trim(),
      details,
    }),
    d.update(schema.runs).set({ ...runUpdate, finalDecision: toDecision, reviewedAt: new Date() }).where(eq(schema.runs.id, runId)),
    invoice
      ? d
          .update(schema.invoices)
          .set({ status, ...(input.action === "relink_po" ? { poId: input.poId } : {}) })
          .where(eq(schema.invoices.id, invoice.id))
      : Promise.resolve(),
  ]);
  return getRun(runId);
}

async function recheckWithPo(runId: string, invoiceId: string, ex: Extraction, vendorId: string, poId: string) {
  const [reference, settings, steps] = await Promise.all([
    loadReferenceData(),
    getSettings(),
    db().select().from(schema.runSteps).where(eq(schema.runSteps.runId, runId)),
  ]);
  // This invoice is already in the history; leave it out so it isn't its own duplicate.
  reference.priorInvoices = reference.priorInvoices.filter((i) => i.id !== invoiceId);
  const vendor = reference.vendors.find((v) => v.id === vendorId);
  if (!vendor) throw new HttpError(409, "The matched vendor no longer exists.");
  const po = reference.purchaseOrders.find((p) => p.id === poId);
  if (!po) throw new HttpError(404, "PO not found.");
  if (po.vendorId !== vendorId) throw new HttpError(400, `${po.poNumber} belongs to a different vendor.`);

  const selfCheck = steps.find((s) => s.stage === "self_check")?.outputJson as { invoiceNumberNorm: string | null; netSubtotal: number | null } | undefined;
  const pm = poMatch({
    ex,
    vendor,
    invoiceNumberNorm: selfCheck?.invoiceNumberNorm ?? (ex.invoiceNumber ? normaliseInvoiceNumber(ex.invoiceNumber) : null),
    netSubtotal: selfCheck?.netSubtotal ?? ex.subtotal,
    ref: reference,
    settings: settings.rules,
    forcePoId: poId,
  });
  // Keep every other stage's findings; replace the PO stage's with the re-check.
  const otherRules = steps.filter((s) => s.stage !== "po_match").flatMap((s) => s.rules as RuleOutcome[]);
  const rules = [...otherRules, ...(pm.rules ?? [])];
  const decided = decide(rules).output;
  return {
    poNumber: po.poNumber,
    decision: decided.decision,
    reasons: decided.reasons,
    poRules: pm.rules ?? [],
    lineChecks: pm.output.lineChecks,
    billing: pm.output.billing,
  };
}
