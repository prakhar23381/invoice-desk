/**
 * Stage 4 — Self-check: arithmetic and sanity checks on what the model read.
 * Pure code; the model's numbers are never trusted to add up.
 */
import { validateGstin } from "../../lib/gstin";
import { normaliseInvoiceNumber } from "../../lib/invoice-number";
import { round2, rupees } from "../../lib/money";
import type { RuleSettings } from "../../lib/settings";
import { hasLineDiscount, lineNet } from "../discount";
import type { Extraction } from "../extraction";
import type { RuleOutcome } from "../types";
import { DAY_MS, broken, fmtDate, parseIsoDate, pass, statusFor, type StageResult } from "./common";

export interface SelfCheckOutput {
  invoiceNumberNorm: string | null;
  invoiceDate: string | null;
  linesSum: number;
  /** Taxable amount after discounts, used downstream: printed, or derived from the lines and taxes when not printed. */
  netSubtotal: number | null;
  mathProblems: string[];
}

/** Key fields whose low confidence sends the invoice to a person. */
const KEY_CONFIDENCE = ["vendor", "invoiceNumber", "invoiceDate", "lines", "totals"] as const;

export function selfCheck(ex: Extraction, settings: RuleSettings, now: Date): StageResult<SelfCheckOutput> {
  const rules: RuleOutcome[] = [];
  const tol = settings.mathToleranceRupees;
  const off = (a: number, b: number) => Math.abs(a - b) > tol;

  // Missing fields
  const missing = [
    !ex.vendorName && "vendor name",
    !ex.invoiceNumber && "invoice number",
    !ex.invoiceDate && "invoice date",
    ex.total === null && "total",
  ].filter(Boolean) as string[];
  rules.push(
    missing.length
      ? broken(
          "MISSING_FIELD",
          ex.total === null ? "reject" : "hold",
          `The invoice has no ${missing.join(", ")}.`,
          { missing },
        )
      : pass("MISSING_FIELD", "Vendor, invoice number, date and total are all present."),
  );

  // Arithmetic
  const problems: string[] = [];
  // Line discounts that the line amounts don't include yet, so they must come off below the lines.
  let notYetTakenOff = 0;
  ex.lines.forEach((l, i) => {
    if (l.qty === null || l.rate === null || l.amount === null) return;
    const expected = lineNet(l)!;
    if (!off(expected, l.amount)) return;
    if (hasLineDiscount(l) && !off(l.qty * l.rate, l.amount)) {
      notYetTakenOff = round2(notYetTakenOff + l.amount - expected);
      return;
    }
    problems.push(
      `Line ${i + 1} (${l.description}): ${l.qty} × ${rupees(l.rate)}${hasLineDiscount(l) ? " less the discount" : ""} = ${rupees(expected)}, but the invoice shows ${rupees(l.amount)}`,
    );
  });
  const linesSum = round2(ex.lines.reduce((s, l) => s + (l.amount ?? 0), 0));
  const taxTotal = ex.taxTotal ?? (ex.taxes.length ? round2(ex.taxes.reduce((s, t) => s + t.amount, 0)) : null);

  // Discount to take off below the lines. A bill total that just repeats the line discounts counts once.
  const billDiscount = ex.discount ?? 0;
  const discount = off(billDiscount, notYetTakenOff) ? round2(billDiscount + notYetTakenOff) : billDiscount;
  const linesNet = round2(linesSum - discount);
  const less = discount ? ` less the discount of ${rupees(discount)}` : "";

  // Bills print the subtotal either before or after the discount. Before it, the discount must still come off.
  let subtotalNet = ex.subtotal;
  if (ex.subtotal !== null && discount) {
    const beforeDiscount = !off(linesSum, ex.subtotal);
    const afterDiscount = !off(linesNet, ex.subtotal);
    const onlyFitsBefore =
      taxTotal !== null && ex.total !== null && off(ex.subtotal + taxTotal, ex.total) && !off(ex.subtotal - discount + taxTotal, ex.total);
    if (!afterDiscount && (beforeDiscount || onlyFitsBefore)) subtotalNet = round2(ex.subtotal - discount);
  }

  if (ex.pricesIncludeTax) {
    if (ex.total !== null && off(linesNet, ex.total))
      problems.push(`Line amounts add up to ${rupees(linesSum)}${less ? `;${less} that is ${rupees(linesNet)}` : ""}, but the total (tax included) is ${rupees(ex.total)}`);
  } else if (ex.subtotal !== null && off(linesSum, ex.subtotal) && off(linesNet, ex.subtotal)) {
    problems.push(`Line amounts add up to ${rupees(linesSum)}${less ? `;${less} that is ${rupees(linesNet)}` : ""}, but the subtotal is ${rupees(ex.subtotal)}`);
  }
  if (ex.subtotal !== null && subtotalNet !== null && taxTotal !== null && ex.total !== null && off(subtotalNet + taxTotal, ex.total))
    problems.push(
      `Subtotal ${rupees(ex.subtotal)}${subtotalNet !== ex.subtotal ? less : ""} + tax ${rupees(taxTotal)} = ${rupees(round2(subtotalNet + taxTotal))}, but the total is ${rupees(ex.total)}`,
    );

  rules.push(
    problems.length
      ? broken("MATH_MISMATCH", "hold", problems.join(". ") + ".", { problems, linesSum, discount, subtotal: ex.subtotal, taxTotal, total: ex.total })
      : pass("MATH_MISMATCH", "Line amounts, subtotal, tax and total add up.", { linesSum, total: ex.total }),
  );

  // Confidence
  const low = KEY_CONFIDENCE.filter((k) => ex.confidence[k] === "low");
  rules.push(
    low.length
      ? broken("EXTRACT_LOW_CONF", "hold", `Some key fields were hard to read (${low.join(", ")}); check them against the document.`, {
          lowConfidence: low,
          notes: ex.readingNotes,
        })
      : pass("EXTRACT_LOW_CONF", "Key fields were read with good confidence."),
  );

  // Dates
  const invDate = parseIsoDate(ex.invoiceDate);
  const dueDate = parseIsoDate(ex.dueDate);
  const dateProblems = [
    ex.invoiceDate && !invDate && `the invoice date "${ex.invoiceDate}" is not a valid date`,
    invDate && invDate.getTime() > now.getTime() + DAY_MS && `the invoice is dated ${fmtDate(invDate)}, in the future`,
    invDate && dueDate && dueDate < invDate && `the due date ${fmtDate(dueDate)} is before the invoice date`,
  ].filter(Boolean) as string[];
  rules.push(
    dateProblems.length
      ? broken("DATE_INVALID", "hold", `Date problem: ${dateProblems.join("; ")}.`)
      : pass("DATE_INVALID", "Dates are sensible."),
  );

  // GSTIN format (a misread is likely on scans, so this is a note, not a hold)
  if (ex.vendorGstin) {
    const g = validateGstin(ex.vendorGstin);
    rules.push(
      g.valid
        ? pass("TAX_ID_INVALID", `GSTIN ${ex.vendorGstin} is valid (${g.state}).`)
        : broken("TAX_ID_INVALID", "note", `GSTIN "${ex.vendorGstin}" fails the format/checksum test (${g.reason}); it may be misprinted or misread.`),
    );
  }

  // Net subtotal for PO checks
  let netSubtotal = subtotalNet;
  if (netSubtotal === null && ex.total !== null && taxTotal !== null) netSubtotal = round2(ex.total - taxTotal);
  if (netSubtotal === null && !ex.pricesIncludeTax && ex.lines.length) netSubtotal = linesNet;

  const invoiceNumberNorm = ex.invoiceNumber ? normaliseInvoiceNumber(ex.invoiceNumber) : null;
  const failed = rules.filter((r) => r.action !== "none");
  return {
    headline: failed.length ? failed.map((r) => r.message).join(" ") : "Totals add up, dates and required fields look right",
    status: statusFor(rules),
    output: { invoiceNumberNorm, invoiceDate: ex.invoiceDate, linesSum, netSubtotal, mathProblems: problems },
    rules,
  };
}
