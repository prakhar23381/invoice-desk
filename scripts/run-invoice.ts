/**
 * Run the pipeline on one PDF and print each stage as it finishes.
 *
 *   pnpm run:invoice fixtures/invoices/files/acme_inv_0587.pdf
 *   pnpm run:invoice <file> --fresh        # ignore the extraction cache
 *   pnpm run:invoice <file> --no-explain   # template explanation, no second AI call
 *   pnpm run:invoice <file> --json         # also print the full result as JSON
 *
 * Reads reference data and settings from the database (run `pnpm seed` first).
 * Nothing is written except the extraction cache.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { dbExtractionCache, loadReferenceData, loadSettings } from "../src/pipeline/reference";
import { runPipeline } from "../src/pipeline/run";
import { STAGE_LABELS, type StepRecord } from "../src/pipeline/types";

const ICON: Record<StepRecord["status"], string> = {
  pending: "·",
  running: "…",
  done: "✔",
  warn: "▲",
  failed: "✖",
  skipped: "–",
};
const DECISION = { approve: "✅ APPROVE", hold: "⏸  HOLD FOR REVIEW", reject: "❌ REJECT" };

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("Usage: pnpm run:invoice <file.pdf> [--fresh] [--no-explain] [--json]");
    process.exit(1);
  }

  const [reference, settings] = await Promise.all([loadReferenceData(), loadSettings()]);
  console.log(`\n${basename(file)}\n`);

  const result = await runPipeline(
    { file: readFileSync(file), fileName: basename(file) },
    {
      reference,
      settings,
      cache: dbExtractionCache,
      forceFresh: args.includes("--fresh"),
      skipAiExplain: args.includes("--no-explain"),
    },
    {
      onStepDone: (s) => {
        const ai = s.ai ? `  [${s.ai.cached ? "cached" : `${s.ai.model}, ${s.ai.inputTokens ?? "?"}→${s.ai.outputTokens ?? "?"} tokens`}]` : "";
        console.log(`${ICON[s.status]} ${s.position}. ${STAGE_LABELS[s.stage].padEnd(20)} ${String(s.durationMs).padStart(6)} ms  ${s.headline}${ai}`);
        for (const w of s.warnings) console.log(`      ⚠ ${w}`);
      },
    },
  );

  console.log(`\n${DECISION[result.decision]}${result.reasons.length ? `  (${result.reasons.join(", ")})` : ""}`);
  console.log("\nChecks:");
  for (const r of result.rules) {
    const mark = r.action === "none" ? "  ✔" : r.action === "note" ? "  ▲" : r.action === "hold" ? "  ⏸" : "  ✖";
    console.log(`${mark} ${r.code.padEnd(22)} ${r.message}`);
  }
  if (result.poCandidates.length) {
    console.log("\nPO candidates:");
    for (const c of result.poCandidates) console.log(`   ${c.poNumber}  ${c.score.toFixed(2)}  ${c.reasons.join("; ")}`);
  }
  console.log(`\nSummary: ${result.summary}`);
  if (result.reviewerQuestion) console.log(`Reviewer question: ${result.reviewerQuestion}`);
  if (result.vendorEmail) console.log(`\nVendor email — ${result.vendorEmail.subject}\n${result.vendorEmail.body}`);
  console.log(`\n${(result.durationMs / 1000).toFixed(1)} s, ${result.tokens.input} input + ${result.tokens.output} output tokens`);

  if (args.includes("--json")) console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
