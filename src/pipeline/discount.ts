/**
 * What a line really costs: discounts on the line, and rates printed with GST
 * in them. Values are checked loosely (`!l.x`) because readings saved before a
 * field was added don't have it.
 */
import { round2 } from "../lib/money";
import type { ExtractedLine } from "./extraction";

type Priced = Pick<ExtractedLine, "qty" | "rate" | "discountPct" | "discount" | "secondDiscountPct" | "rateIncludesTax" | "taxRate">;

export const hasLineDiscount = (l: Priced) => !!l.discount || !!l.discountPct || !!l.secondDiscountPct;

/** The line before discounts; null when quantity or rate is not printed. */
export const lineGross = (l: Priced): number | null => (l.qty == null || l.rate == null ? null : l.qty * l.rate);

function unrounded(l: Priced): number | null {
  const gross = lineGross(l);
  if (gross === null) return null;
  // The first discount's rupee amount wins over its %; a second one comes off what is left.
  let net = l.discount ? gross - l.discount : gross * (1 - (l.discountPct || 0) / 100);
  net *= 1 - (l.secondDiscountPct || 0) / 100;
  return l.rateIncludesTax ? net / (1 + (l.taxRate || 0) / 100) : net;
}

/** qty × rate after the line's discounts, before GST; null when quantity or rate is not printed. */
export function lineNet(l: Priced): number | null {
  const net = unrounded(l);
  return net === null ? null : round2(net);
}

/** Unit price after the line's discounts: what the buyer really pays per unit. null for free goods (nothing is paid for them). */
export function effectiveRate(l: Priced): number | null {
  if (l.rate == null || l.qty === 0) return null;
  if (l.qty == null) return unrounded({ ...l, qty: 1, discount: null });
  return unrounded(l)! / l.qty;
}

/**
 * How far a line amount may be off through rounding alone. Printed rates are
 * rounded to a paisa, which adds up on large quantities: 960 pieces at ₹0.68
 * can really be anything from ₹648.00 to ₹657.60.
 */
export const roundingSlack = (l: Priced) => (l.qty ?? 0) * 0.005;
