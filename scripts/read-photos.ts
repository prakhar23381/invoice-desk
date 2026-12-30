/**
 * Reads a folder of real bill photos and checks whether each reading adds up,
 * which needs no answer key. Each photo is treated as one bill, unless the
 * results folder has a groups.json that puts pages together, in order:
 *   { "bill-1": ["page1.jpg", "page2.jpg"], ... }
 *
 *   pnpm tsx scripts/read-photos.ts <photo folder> <results folder> [how many at once]
 *
 * Uses LLM_PROVIDER (default claude-cli). Photos already read are skipped, so
 * run it again to continue. Keep the photos and results out of git: they can
 * hold people's details. Long numbers are masked in the saved results.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { validateGstin } from "../src/lib/gstin";
import { DEFAULT_RULE_SETTINGS as S } from "../src/lib/settings";
import type { Extraction } from "../src/pipeline/extraction";
import { extract } from "../src/pipeline/stages/extract";
import { selfCheck } from "../src/pipeline/stages/self-check";
import { photosToPdf } from "../src/server/photos";

type Saved = { ex: Extraction; ai?: { model: string }; s: number };

const [P, O, par] = process.argv.slice(2);
if (!P || !O) throw new Error("Usage: pnpm tsx scripts/read-photos.ts <photo folder> <results folder> [how many at once]");
process.env.LLM_PROVIDER ??= "claude-cli";
mkdirSync(O + "/read", { recursive: true });
const groups: Record<string, string[]> = existsSync(`${O}/groups.json`)
  ? JSON.parse(readFileSync(`${O}/groups.json`, "utf8"))
  : Object.fromEntries(
      readdirSync(P)
        .filter((f) => /\.jpe?g$/i.test(f))
        .map((f) => [f, [f]]),
    );
/** One name per bill. */
const photos = Object.keys(groups).sort();
const todo = photos.filter((f) => !existsSync(`${O}/read/${f}.json`));
// Long numbers (phones, bank accounts) are masked before anything is saved.
const maskText = (s: string) => s.replace(/\d(?:[ -]?\d){8,}/g, (m) => "•".repeat(m.length - 3) + m.slice(-3));
const mask = (s: string | null) => (s ? maskText(s) : s);
/** A usage limit or sign-in problem fails every call, so stop instead of going through all the photos. */
let failures = 0;
const end = Date.now() + Number(process.env.STOP_AFTER_S ?? 540) * 1000;
async function main() {
  await Promise.all(
    Array.from({ length: Number(par ?? 3) }, async () => {
      while (todo.length && Date.now() < end && failures < 3) {
        const f = todo.shift()!,
          t = Date.now();
        try {
          const pdf = await photosToPdf(groups[f].map((name) => ({ file: readFileSync(`${P}/${name}`), name })));
          const r = await extract(pdf, "", { lookTwice: true });
          const e = r.output;
          e.bankAccount = mask(e.bankAccount);
          e.vendorAddress = null;
          e.readingNotes = e.readingNotes.map(maskText);
          if (e.sources)
            for (const k of Object.keys(e.sources) as (keyof Extraction["sources"])[]) if (k !== "invoiceNumber") e.sources[k] = mask(e.sources[k]);
          writeFileSync(`${O}/read/${f}.json`, JSON.stringify({ ex: e, ai: r.ai, s: (Date.now() - t) / 1000 }, null, 1));
          console.log(f, "ok", ((Date.now() - t) / 1000).toFixed(0) + "s");
          failures = 0;
        } catch (err) {
          failures++;
          console.log(f, "FAILED", String(err instanceof Error ? err.message : err).slice(0, 300));
        }
      }
    }),
  );
  const rows = photos
    .filter((f) => existsSync(`${O}/read/${f}.json`))
    .map((f) => {
      const { ex, s, ai } = JSON.parse(readFileSync(`${O}/read/${f}.json`, "utf8")) as Saved;
      const c = selfCheck(ex, S, new Date()),
        low = Object.entries(ex.confidence)
          .filter(([, v]) => v === "low")
          .map(([k]) => k);
      // "Checkable" means there were enough printed numbers for the arithmetic check to mean something.
      const lines = ex.lines.filter((l) => l.qty != null && l.rate != null && l.amount != null).length;
      const checkable =
        !ex.isPartOfLongerBill && ex.lines.length > 0 && lines === ex.lines.length && ex.subtotal != null && ex.taxTotal != null && ex.total != null;
      return {
        bill: f,
        pages: groups[f].length,
        partial: ex.isPartOfLongerBill,
        numberUnclear: c.rules!.some((r) => r.code === "ID_UNCERTAIN" && r.action !== "none"),
        secondReading: !!ex.secondReading,
        isInvoice: ex.isInvoice,
        type: ex.documentType,
        lines: ex.lines.length,
        checkable,
        addsUp: c.output.mathProblems.length === 0,
        problems: c.output.mathProblems,
        missing: c.rules!.filter((r) => r.code === "MISSING_FIELD" && r.action !== "none").map((r) => r.message),
        low,
        gstinValid: ex.vendorGstin ? validateGstin(ex.vendorGstin).valid : null,
        lineDiscounts: ex.lines.filter((l) => l.discount || l.discountPct).length,
        billDiscount: ex.discount ?? null,
        notes: ex.readingNotes,
        seconds: s,
        model: ai?.model,
      };
    });
  writeFileSync(O + "/summary.json", JSON.stringify(rows, null, 1));
  const n = (f: (r: (typeof rows)[number]) => unknown) => rows.filter(f).length;
  console.log({
    read: rows.length,
    of: photos.length,
    partial: n((r) => r.partial),
    numberUnclear: n((r) => r.numberUnclear),
    noSecondReading: n((r) => !r.secondReading),
    notInvoice: n((r) => !r.isInvoice),
    checkable: n((r) => r.isInvoice && r.checkable),
    checkableAndAddsUp: n((r) => r.isInvoice && r.checkable && r.addsUp),
    checkableDoesNotAddUp: n((r) => r.isInvoice && r.checkable && !r.addsUp),
    notCheckable: n((r) => r.isInvoice && !r.checkable),
    missingKeyField: n((r) => r.missing.length),
    anyLow: n((r) => r.low.length),
    gstinValid: n((r) => r.gstinValid === true),
    gstinInvalid: n((r) => r.gstinValid === false),
    gstinNone: n((r) => r.gstinValid === null),
    withLineDiscount: n((r) => r.lineDiscounts),
    withBillDiscount: n((r) => r.billDiscount),
    avgSeconds: rows.length ? +(rows.reduce((a, r) => a + r.seconds, 0) / rows.length).toFixed(1) : 0,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
