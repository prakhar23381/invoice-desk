/**
 * Puts each line on one footing before the checks: quantity and rate for the
 * same unit, and rates before GST marked as such. Bills print cases beside a
 * per-piece rate, or a rate per dozen beside pieces, and the model may return
 * them as printed.
 *
 * A line is changed only when it doesn't work out as read and a
 * printed fact (pack size or GST %) makes it equal the printed amount. Each
 * change is written in the reading notes. Printed amounts are never changed.
 */
import { round2, rupees } from "../lib/money";
import { lineNet, roundingSlack } from "./discount";
import type { ExtractedLine, Extraction } from "./extraction";

const TOLERANCE = 1;

const fits = (l: ExtractedLine) => {
  const net = lineNet(l);
  return net !== null && Math.abs(net - l.amount!) <= Math.max(TOLERANCE, roundingSlack(l));
};

export function settleLine(l: ExtractedLine): { line: ExtractedLine; note?: string } {
  if (!l.qty || !l.rate || !l.amount || fits(l)) return { line: l };

  const options: { line: ExtractedLine; note: string }[] = [];
  const pack = l.unitsPerPack;
  if (pack && pack > 1) {
    options.push({ line: { ...l, qty: round2(l.qty * pack), unit: "pcs" }, note: `${l.qty} packs of ${pack} counted as ${round2(l.qty * pack)} pieces` });
    options.push({ line: { ...l, rate: l.rate / pack }, note: `rate of ${rupees(l.rate)} taken as the price of ${pack}` });
  }
  // Some bills take the rupee discount off after removing GST from the rate, others before.
  if (l.taxRate && l.discount)
    options.push({ line: { ...l, rate: l.rate / (1 + l.taxRate / 100), rateIncludesTax: false }, note: `rate of ${rupees(l.rate)} includes ${l.taxRate}% GST, the discount doesn't` });
  if (l.taxRate && !l.rateIncludesTax) options.push({ line: { ...l, rateIncludesTax: true }, note: `rate of ${rupees(l.rate)} includes ${l.taxRate}% GST` });

  // On small discounts both GST readings can fit within the tolerance; the closer one is right.
  const gap = (o: { line: ExtractedLine }) => Math.abs(lineNet(o.line)! - l.amount!);
  const [best] = options.filter((o) => fits(o.line)).sort((a, b) => gap(a) - gap(b));
  return best ?? { line: l };
}

export function settle(ex: Extraction): Extraction {
  const notes: string[] = [];
  const lines = ex.lines.map((l, i) => {
    // Amounts that include GST are compared with a rate that includes it, so leave those alone.
    const { line, note } = ex.pricesIncludeTax ? { line: l } : settleLine(l);
    if (note) notes.push(`Line ${i + 1}: ${note}.`);
    return line;
  });
  return notes.length ? { ...ex, lines, readingNotes: [...ex.readingNotes, ...notes] } : ex;
}
