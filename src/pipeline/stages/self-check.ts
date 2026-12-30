/**
 * Stage 4 — Self-check: arithmetic and sanity checks on what the model read.
 * Pure code; the model's numbers are never trusted to add up.
 */
import { validateGstin } from "../../lib/gstin";
import { normaliseInvoiceNumber } from "../../lib/invoice-number";
import { round2, rupees } from "../../lib/money";
import type { RuleSettings } from "../../lib/settings";
import { hasLineDiscount, lineGross, lineNet, roundingSlack } from "../discount";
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
  const partial = !!ex.isPartOfLongerBill;
  rules.push(
    partial
      ? broken("PAGES_MISSING", "hold", "This looks like only some pages of a longer bill. Upload all its pages together.")
      : pass("PAGES_MISSING", "The bill looks complete."),
  );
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
          ex.total === null && !partial ? "reject" : "hold",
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
    if (l.amount === 0) return; // free goods, often printed with their normal rate
    const expected = lineNet(l)!;
    const slack = Math.max(tol, roundingSlack(l));
    if (Math.abs(expected - l.amount) <= slack) return;
    if (hasLineDiscount(l) && !l.rateIncludesTax && Math.abs(lineGross(l)! - l.amount) <= slack) {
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

  // With pages missing, the lines can't be expected to add up to the totals.
  if (partial) {
    // nothing to compare
  } else if (ex.pricesIncludeTax) {
    if (ex.total !== null && off(linesNet - (ex.afterTaxDeduction ?? 0), ex.total))
      problems.push(`Line amounts add up to ${rupees(linesSum)}${less ? `;${less} that is ${rupees(linesNet)}` : ""}, but the total (tax included) is ${rupees(ex.total)}`);
  } else if (ex.subtotal !== null && off(linesSum, ex.subtotal) && off(linesNet, ex.subtotal)) {
    problems.push(`Line amounts add up to ${rupees(linesSum)}${less ? `;${less} that is ${rupees(linesNet)}` : ""}, but the subtotal is ${rupees(ex.subtotal)}`);
  }
  const deduction = ex.afterTaxDeduction ?? 0;
  if (ex.subtotal !== null && subtotalNet !== null && taxTotal !== null && ex.total !== null && off(subtotalNet + taxTotal - deduction, ex.total))
    problems.push(
      `Subtotal ${rupees(ex.subtotal)}${subtotalNet !== ex.subtotal ? less : ""} + tax ${rupees(taxTotal)}${deduction ? ` less ${rupees(deduction)}` : ""} = ${rupees(round2(subtotalNet + taxTotal - deduction))}, but the total is ${rupees(ex.total)}`,
    );

  rules.push(
    problems.length
      ? broken("MATH_MISMATCH", "hold", problems.join(". ") + ".", { problems, linesSum, discount, subtotal: ex.subtotal, taxTotal, total: ex.total })
      : pass("MATH_MISMATCH", "Line amounts, subtotal, tax and total add up.", { linesSum, total: ex.total }),
  );

  // Lines that quantity × rate can't vouch for: a misread quantity there would go unnoticed
  const unchecked = ex.lines.flatMap((l, i) => (l.amount && (l.qty === null || l.rate === null) ? [`line ${i + 1} (${l.description})`] : []));
  rules.push(
    unchecked.length
      ? broken("LINE_UNCHECKED", "hold", `No quantity or rate was read for ${unchecked.slice(0, 3).join(", ")}${unchecked.length > 3 ? ` and ${unchecked.length - 3} more` : ""}, so the amount can't be checked. Compare with the bill.`)
      : pass("LINE_UNCHECKED", "Every line has a quantity and a rate."),
  );
  rules.push(
    ex.changedByHand
      ? broken("CHANGED_BY_HAND", "hold", `The bill was changed by hand: ${ex.changedByHand} The printed amounts may no longer be what is owed.`)
      : pass("CHANGED_BY_HAND", "No lines or numbers changed by hand."),
  );

  // Second reading of the identifiers, on scans and photos
  if (ex.secondReading) {
    const same = (a: string, b: string) => normaliseInvoiceNumber(a) === normaliseInvoiceNumber(b);
    const second = ex.secondReading;
    const unclear = [
      ex.invoiceNumber && second.invoiceNumber && !same(ex.invoiceNumber, second.invoiceNumber) && `the bill number as ${ex.invoiceNumber} and as ${second.invoiceNumber}`,
      ex.vendorGstin && second.vendorGstin && !validateGstin(ex.vendorGstin).valid && ex.vendorGstin !== second.vendorGstin && `the GSTIN as ${ex.vendorGstin} and as ${second.vendorGstin}`,
    ].filter(Boolean) as string[];
    rules.push(
      unclear.length
        ? broken("ID_UNCERTAIN", "hold", `Two readings differ: ${unclear.join("; ")}. Check the bill.`, { second })
        : pass("ID_UNCERTAIN", "Two readings of the bill number and GSTIN agree."),
    );
  }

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
  if (netSubtotal === null && ex.total !== null && taxTotal !== null) netSubtotal = round2(ex.total + deduction - taxTotal);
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
