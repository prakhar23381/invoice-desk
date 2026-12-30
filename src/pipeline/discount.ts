/**
 * Discounts, on a line or on the whole bill. `== null` throughout because
 * readings saved before discounts were added don't have these fields.
 */
import { round2 } from "../lib/money";
import type { ExtractedLine } from "./extraction";

type Priced = Pick<ExtractedLine, "qty" | "rate" | "discountPct" | "discount">;

export const hasLineDiscount = (l: Priced) => !!l.discount || !!l.discountPct;

/** qty × rate after the line's discount; null when either is not printed. The rupee amount wins over the %. */
export function lineNet(l: Priced): number | null {
  if (l.qty == null || l.rate == null) return null;
  const gross = l.qty * l.rate;
  if (l.discount) return round2(gross - l.discount);
  if (l.discountPct) return round2(gross * (1 - l.discountPct / 100));
  return round2(gross);
}

/** Unit price after the line's discount: what the buyer really pays per unit. */
export function effectiveRate(l: Priced): number | null {
  if (l.rate == null || !hasLineDiscount(l)) return l.rate;
  if (!l.discount) return l.rate * (1 - l.discountPct! / 100);
  return l.qty ? l.rate - l.discount / l.qty : l.rate;
}
