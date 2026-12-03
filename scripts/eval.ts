/**
 * Runs every scenario through the full pipeline and scores it.
 *
 *   pnpm eval                          # all scenarios, fresh extraction with the default model order
 *   pnpm eval HP-1 EC-4                # some scenarios
 *   pnpm eval --cached                 # reuse cached extractions (tests the rules, not the model)
 *   pnpm eval --models gemini-3.6-flash,gemini-3.5-flash   # compare models one by one
 *   pnpm eval --explain                # include the AI explanation stage (slower, uses more quota)
 *
 * Two scores per scenario:
 *   - Decision: the right approve/hold/reject, every expected reason present,
 *     and the right PO. Extra reasons are listed but don't fail the case.
 *   - Extraction: fields read correctly, compared with the ground truth.
 *
 * Writes eval/RESULTS.md. Needs a seeded database (`pnpm seed`).
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import { SCENARIOS } from "../fixtures/invoices/scenarios";
import { activeModel, activeProvider, geminiModels } from "../src/lib/llm";
import type { Extraction } from "../src/pipeline/extraction";
import { poRefKey, similarity } from "../src/pipeline/match";
import { dbExtractionCache, loadReferenceData, loadSettings } from "../src/pipeline/reference";
import { runPipeline } from "../src/pipeline/run";
import type { RunResult } from "../src/pipeline/types";

interface GroundTruth {
  vendorName: string;
  vendorGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  poReference: string | null;
  currency: string;
  pricesIncludeTax: boolean;
  lines: { description: string; qty: number; rate: number; amount: number }[];
  subtotal: number;
  taxTotal: number;
  total: number;
  bankAccount: string | null;
  bankIfsc: string | null;
}

interface CaseResult {
  id: string;
  ok: boolean;
  expected: { decision: string; reasons: string[]; po?: string };
  got: { decision: string; reasons: string[]; po: string | null; error?: string };
  missingReasons: string[];
  extraReasons: string[];
  extraction: { correct: number; total: number; wrong: string[] } | null;
  model: string | null;
  durationMs: number;
  tokens: { input: number; output: number };
}

// ---------- extraction scoring ----------

const num = (a: number | null | undefined, b: number | null | undefined) =>
  a == null || b == null ? a == b : Math.abs(a - b) <= 0.01;
const str = (a: string | null | undefined, b: string | null | undefined) =>
  (a ?? "").replace(/\s+/g, " ").trim().toUpperCase() === (b ?? "").replace(/\s+/g, " ").trim().toUpperCase();
const digits = (s: string | null | undefined) => (s ?? "").replace(/\D/g, "");

function scoreExtraction(ex: Extraction, gt: GroundTruth) {
  const checks: [string, boolean, unknown, unknown][] = [
    ["vendorName", similarity(ex.vendorName ?? "", gt.vendorName) >= 0.8, ex.vendorName, gt.vendorName],
    ["vendorGstin", str(ex.vendorGstin, gt.vendorGstin), ex.vendorGstin, gt.vendorGstin],
    ["invoiceNumber", str(ex.invoiceNumber, gt.invoiceNumber), ex.invoiceNumber, gt.invoiceNumber],
    ["invoiceDate", ex.invoiceDate === gt.invoiceDate, ex.invoiceDate, gt.invoiceDate],
    ["dueDate", (ex.dueDate ?? null) === gt.dueDate, ex.dueDate, gt.dueDate],
    // Same PO numbers count as correct ("2026/0430" for "Order Ref 2026/0430")
    ["poReference", poRefKey(ex.poReference ?? "") === poRefKey(gt.poReference ?? ""), ex.poReference, gt.poReference],
    ["currency", str(ex.currency, gt.currency), ex.currency, gt.currency],
    ["pricesIncludeTax", ex.pricesIncludeTax === gt.pricesIncludeTax, ex.pricesIncludeTax, gt.pricesIncludeTax],
    ["subtotal", num(ex.subtotal, gt.subtotal), ex.subtotal, gt.subtotal],
    ["taxTotal", num(ex.taxTotal, gt.taxTotal), ex.taxTotal, gt.taxTotal],
    ["total", num(ex.total, gt.total), ex.total, gt.total],
    ["bankAccount", digits(ex.bankAccount) === digits(gt.bankAccount), ex.bankAccount, gt.bankAccount],
    ["bankIfsc", str(ex.bankIfsc, gt.bankIfsc), ex.bankIfsc, gt.bankIfsc],
    ["lineCount", ex.lines.length === gt.lines.length, ex.lines.length, gt.lines.length],
  ];
  gt.lines.forEach((l, i) => {
    const e = ex.lines[i];
    checks.push([`line${i + 1}.qty`, num(e?.qty, l.qty), e?.qty, l.qty]);
    checks.push([`line${i + 1}.rate`, num(e?.rate, l.rate), e?.rate, l.rate]);
    checks.push([`line${i + 1}.amount`, num(e?.amount, l.amount), e?.amount, l.amount]);
  });
  const wrong = checks.filter((c) => !c[1]).map(([f, , got, want]) => `${f}: got ${JSON.stringify(got)}, want ${JSON.stringify(want)}`);
  return { correct: checks.length - wrong.length, total: checks.length, wrong };
}

// ---------- run ----------

async function evalOnce(ids: string[], opts: { cached: boolean; explain: boolean }): Promise<CaseResult[]> {
  const [reference, settings] = await Promise.all([loadReferenceData(), loadSettings()]);
  const results: CaseResult[] = [];

  for (const s of SCENARIOS.filter((x) => !ids.length || ids.includes(x.id))) {
    const expectedFile = JSON.parse(readFileSync(`fixtures/expected/${s.id}.json`, "utf8"));
    const expectedPo = s.expected.matchedPo ?? s.expected.topPoCandidate;
    const path = expectedFile.file as string;
    process.stdout.write(`${s.id.padEnd(5)} ${basename(s.file).padEnd(38)} `);

    let res: RunResult | null = null;
    let error: string | undefined;
    const started = Date.now();
    try {
      res = await runPipeline(
        { file: readFileSync(path), fileName: basename(path) },
        { reference, settings, cache: dbExtractionCache, forceFresh: !opts.cached, skipAiExplain: !opts.explain },
      );
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
    }

    const got = {
      decision: res?.decision ?? "error",
      reasons: res?.reasons ?? [],
      po: res?.matchedPo?.poNumber ?? res?.poCandidates[0]?.poNumber ?? null,
      error,
    };
    const missingReasons = s.expected.reasons.filter((r) => !got.reasons.includes(r as never));
    const extraReasons = got.reasons.filter((r) => !s.expected.reasons.includes(r));
    const ok = got.decision === s.expected.decision && !missingReasons.length && (!expectedPo || got.po === expectedPo);
    const extraction = res?.extraction ? scoreExtraction(res.extraction, expectedFile.groundTruth) : null;
    const extractStep = res?.steps.find((st) => st.stage === "extract");

    const r: CaseResult = {
      id: s.id,
      ok,
      expected: { decision: s.expected.decision, reasons: s.expected.reasons, po: expectedPo },
      got,
      missingReasons,
      extraReasons,
      extraction,
      model: extractStep?.ai?.cached ? "cache" : (extractStep?.ai?.model ?? null),
      durationMs: Date.now() - started,
      tokens: res?.tokens ?? { input: 0, output: 0 },
    };
    results.push(r);

    console.log(
      `${ok ? "PASS" : "FAIL"}  ${got.decision.padEnd(7)} ${got.reasons.join(",") || "—"}` +
        (extraReasons.length ? `  (extra: ${extraReasons.join(",")})` : "") +
        (missingReasons.length ? `  (missing: ${missingReasons.join(",")})` : "") +
        (expectedPo && got.po !== expectedPo ? `  (PO ${got.po}, want ${expectedPo})` : "") +
        (extraction ? `  fields ${extraction.correct}/${extraction.total}` : "") +
        `  ${(r.durationMs / 1000).toFixed(1)}s` +
        (error ? `\n      error: ${error}` : ""),
    );
    if (extraction?.wrong.length) for (const w of extraction.wrong) console.log(`      ✗ ${w}`);
  }
  return results;
}

function report(label: string, results: CaseResult[]): string {
  const passed = results.filter((r) => r.ok).length;
  const fields = results.reduce((a, r) => ({ c: a.c + (r.extraction?.correct ?? 0), t: a.t + (r.extraction?.total ?? 0) }), { c: 0, t: 0 });
  const secs = results.map((r) => r.durationMs / 1000);
  const avg = secs.reduce((a, b) => a + b, 0) / Math.max(1, secs.length);
  const tokens = results.reduce((a, r) => ({ i: a.i + r.tokens.input, o: a.o + r.tokens.output }), { i: 0, o: 0 });
  const rows = results.map(
    (r) =>
      `| ${r.id} | ${r.ok ? "✅" : "❌"} | ${r.expected.decision} ${r.expected.reasons.join(", ")} | ${r.got.decision} ${r.got.reasons.join(", ")} | ${r.extraction ? `${r.extraction.correct}/${r.extraction.total}` : "—"} | ${r.model ?? "—"} | ${(r.durationMs / 1000).toFixed(1)} |`,
  );
  return [
    `### ${label}`,
    "",
    `**Decisions: ${passed}/${results.length} correct.** Extraction: ${fields.c}/${fields.t} fields (${fields.t ? ((fields.c / fields.t) * 100).toFixed(1) : 0}%). Avg ${avg.toFixed(1)} s per invoice, ${Math.round(tokens.i / Math.max(1, results.length))} input + ${Math.round(tokens.o / Math.max(1, results.length))} output tokens per invoice.`,
    "",
    "| Scenario | OK | Expected | Got | Fields | Model | Seconds |",
    "|---|---|---|---|---|---|---|",
    ...rows,
    "",
    ...results.filter((r) => r.extraction?.wrong.length).flatMap((r) => [`- ${r.id} misread: ${r.extraction!.wrong.join("; ")}`]),
  ].join("\n");
}

async function main() {
  const args = process.argv.slice(2);
  const flag = (name: string) => args.includes(`--${name}`);
  const modelsArg = args[args.indexOf("--models") + 1];
  const models = args.includes("--models") ? modelsArg.split(",") : [null];
  const ids = args.filter((a, i) => !a.startsWith("--") && args[i - 1] !== "--models");
  const opts = { cached: flag("cached"), explain: flag("explain") };

  const sections: string[] = [];
  let allOk = true;
  for (const model of models) {
    if (model) process.env.GEMINI_MODELS = model;
    const label = opts.cached
      ? "Cached model extractions (saved from earlier live Gemini runs; no new AI calls)"
      : activeProvider() === "grok"
        ? `Grok ${activeModel()} (xAI API)`
        : activeProvider() !== "gemini"
        ? `Claude ${activeModel()} (${activeProvider() === "claude-cli" ? "via local Claude Code CLI" : "API"})`
        : model ?? `Default model order (${geminiModels().join(" → ")})`;
    console.log(`\n=== ${label} ===`);
    const results = await evalOnce(ids, opts);
    allOk &&= results.every((r) => r.ok);
    sections.push(report(label, results));
  }

  mkdirSync("eval", { recursive: true });
  writeFileSync(
    "eval/RESULTS.md",
    [`# Eval results`, "", `Run ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC with \`pnpm eval ${args.join(" ")}\`.`, "", ...sections].join("\n\n") + "\n",
  );
  console.log("\nWrote eval/RESULTS.md");
  process.exit(allOk ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
