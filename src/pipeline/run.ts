/**
 * Runs the nine stages in order. Each stage's record is passed to the hooks
 * as soon as it finishes (Phase 3 saves them to `run_steps` for the live view).
 *
 * If the file is unreadable or not an invoice, the checking stages are
 * skipped and the run goes straight to decide → explain → output, so every
 * run ends with a decision and a reason.
 */
import type { Extraction } from "./extraction";
import { decide } from "./stages/decide";
import { explain } from "./stages/explain";
import { extract } from "./stages/extract";
import { intake } from "./stages/intake";
import { poMatch, type PoMatchOutput } from "./stages/po-match";
import { readPdf } from "./stages/read-pdf";
import { selfCheck, type SelfCheckOutput } from "./stages/self-check";
import { vendorMatch } from "./stages/vendor-match";
import type { StageResult } from "./stages/common";
import {
  STAGES,
  type PipelineDeps,
  type PipelineHooks,
  type PipelineInput,
  type RuleOutcome,
  type RunResult,
  type Stage,
  type StepRecord,
  type VendorRec,
} from "./types";

export class StageError extends Error {
  constructor(
    public stage: Stage,
    public step: StepRecord,
    cause: unknown,
  ) {
    super(`${stage} failed: ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}

export async function runPipeline(
  input: PipelineInput,
  deps: PipelineDeps,
  hooks: PipelineHooks = {},
): Promise<RunResult> {
  const started = Date.now();
  const now = deps.now ?? new Date();
  const steps: StepRecord[] = [];
  const rules: RuleOutcome[] = [];

  async function step<Out>(stage: Stage, fn: () => StageResult<Out> | Promise<StageResult<Out>>): Promise<StepRecord<Out>> {
    const position = STAGES.indexOf(stage) + 1;
    await hooks.onStepStart?.(stage, position);
    const startedAt = new Date();
    let res: StageResult<Out>;
    try {
      res = await fn();
    } catch (err) {
      const finishedAt = new Date();
      const failed: StepRecord = {
        stage,
        position,
        status: "failed",
        startedAt,
        finishedAt,
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        headline: `Failed: ${err instanceof Error ? err.message : String(err)}`,
        output: null,
        warnings: [],
        rules: [],
      };
      steps.push(failed);
      await hooks.onStepDone?.(failed);
      throw new StageError(stage, failed, err);
    }
    const finishedAt = new Date();
    const record: StepRecord<Out> = {
      stage,
      position,
      status: res.status ?? (res.rules?.some((r) => r.action === "reject") ? "failed" : res.rules?.some((r) => r.action !== "none") || res.warnings?.length ? "warn" : "done"),
      startedAt,
      finishedAt,
      durationMs: finishedAt.getTime() - startedAt.getTime(),
      headline: res.headline,
      output: res.output,
      warnings: res.warnings ?? [],
      rules: res.rules ?? [],
      ai: res.ai,
    };
    steps.push(record);
    rules.push(...record.rules);
    await hooks.onStepDone?.(record);
    return record;
  }

  async function skip(stage: Stage, why: string) {
    const position = STAGES.indexOf(stage) + 1;
    const at = new Date();
    const record: StepRecord = { stage, position, status: "skipped", startedAt: at, finishedAt: at, durationMs: 0, headline: why, output: null, warnings: [], rules: [] };
    steps.push(record);
    await hooks.onStepDone?.(record);
  }

  // 1–3
  const intakeStep = await step("intake", () => intake(input, deps.reference));
  const fileHash = intakeStep.output.fileHash;
  const pdfStep = await step("read_pdf", () => readPdf(input.file));

  let ex: Extraction | null = null;
  if (pdfStep.output.readable) {
    const exStep = await step("extract", () => extract(input.file, fileHash, { cache: deps.cache, forceFresh: deps.forceFresh, lookTwice: pdfStep.output.kind === "scanned" }));
    ex = exStep.output;
  } else {
    await skip("extract", "Skipped: the PDF could not be opened");
  }

  // 4–6
  let vendor: VendorRec | null = null;
  let po: PoMatchOutput | null = null;
  if (ex?.isInvoice) {
    const sc: StepRecord<SelfCheckOutput> = await step("self_check", () => selfCheck(ex!, deps.settings, now));
    const vm = await step("vendor_match", () => vendorMatch(ex!, deps.reference));
    vendor = vm.output.vendor;
    if (vendor) {
      const v = vendor;
      const pm = await step("po_match", () =>
        poMatch({
          ex: ex!,
          vendor: v,
          invoiceNumberNorm: sc.output.invoiceNumberNorm,
          netSubtotal: sc.output.netSubtotal,
          ref: deps.reference,
          settings: deps.settings,
        }),
      );
      po = pm.output;
    } else {
      await skip("po_match", "Skipped: no known vendor to match POs against");
    }
  } else {
    const why = ex ? "Skipped: not an invoice" : "Skipped: nothing was extracted";
    for (const s of ["self_check", "vendor_match", "po_match"] as const) await skip(s, why);
  }

  // 7–9
  const decision = await step("decide", () => decide(rules));
  const { decision: verdict, reasons } = decision.output;
  const explanation = await step("explain", () =>
    explain({ decision: verdict, rules, ex, vendor, poNumber: po?.po?.poNumber ?? null, skipAi: deps.skipAiExplain }),
  );
  const route = verdict === "approve" ? "ready_to_pay" : verdict === "hold" ? "review_queue" : "vendor_email";
  await step("output", () => ({
    headline: {
      ready_to_pay: "Marked ready to pay",
      review_queue: "Sent to the review queue",
      vendor_email: "Rejected; email to the vendor drafted",
    }[route],
    status: "done" as const,
    output: { route },
  }));

  const tokens = steps.reduce(
    (t, s) => ({ input: t.input + (s.ai?.inputTokens ?? 0), output: t.output + (s.ai?.outputTokens ?? 0) }),
    { input: 0, output: 0 },
  );

  return {
    decision: verdict,
    reasons,
    rules,
    steps,
    fileHash,
    extraction: ex,
    vendorId: vendor?.id ?? null,
    vendorName: vendor?.name ?? null,
    matchedPo: po?.po && po.method ? { id: po.po.id, poNumber: po.po.poNumber, method: po.method } : null,
    poCandidates: po?.candidates ?? [],
    summary: explanation.output.summary,
    reviewerQuestion: explanation.output.reviewerQuestion,
    vendorEmail: explanation.output.vendorEmail,
    route,
    durationMs: Date.now() - started,
    tokens,
  };
}
