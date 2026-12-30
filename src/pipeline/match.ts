/**
 * Fuzzy matching helpers: vendor names, PO references and line items.
 * Deliberately simple and explainable — every score can be read back as
 * "these words matched".
 */
import { effectiveRate } from "./discount";
import type { ExtractedLine } from "./extraction";
import type { PoLineRec, PoRec } from "./types";

const STOPWORDS = new Set(["the", "and", "of", "for", "with", "per", "in", "x", "a", "an", "to", "on"]);
const LEGAL_SUFFIXES = new Set(["pvt", "private", "ltd", "limited", "llp", "co", "company", "inc"]);

export function tokens(s: string, drop: Set<string> = STOPWORDS): string[] {
  return s
    .normalize("NFC")
    .replace(/[\u200c\u200d]/g, "") // invisible joiners in Indian scripts
    .toLowerCase()
    .replace(/(\d)([a-z])/g, "$1 $2")
    .replace(/([a-z])(\d)/g, "$1 $2")
    .split(/[^\p{L}\p{M}\p{N}]+/u) // any script: names may be in Hindi, Kannada, ...
    .filter((t) => t && !drop.has(t));
}

/** Dice coefficient on word sets: 1 = same words, 0 = nothing in common. */
export function similarity(a: string, b: string, drop?: Set<string>): number {
  const A = new Set(tokens(a, drop));
  const B = new Set(tokens(b, drop));
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const t of A) if (B.has(t)) common++;
  return (2 * common) / (A.size + B.size);
}

export function vendorNameSimilarity(a: string, b: string): number {
  return similarity(a, b, new Set([...STOPWORDS, ...LEGAL_SUFFIXES]));
}

/**
 * Digit groups of a PO reference with leading zeros dropped, so
 * "PO-2026-0430", "PO/2026/430" and "Order Ref 2026/0430" all give "2026-430".
 */
export function poRefKey(ref: string): string {
  return (ref.match(/\d+/g) ?? []).map((g) => g.replace(/^0+(?=\d)/, "")).join("-");
}

export function findPoByReference(
  ref: string,
  pos: PoRec[],
): { po: PoRec; method: "exact" | "normalised" } | null {
  const clean = ref.trim().toUpperCase();
  const exact = pos.find((p) => p.poNumber.toUpperCase() === clean);
  if (exact) return { po: exact, method: "exact" };
  const key = poRefKey(ref);
  if (!key) return null;
  const byKey = pos.filter((p) => poRefKey(p.poNumber) === key);
  return byKey.length === 1 ? { po: byKey[0], method: "normalised" } : null;
}

export const isService = (hsn: string | null | undefined) => !!hsn && hsn.startsWith("99"); // SAC codes start with 99

/** Invoice unit price after the line discount and without GST, for comparing with the PO (PO prices are net of tax). */
export function netRate(line: ExtractedLine, poLine: PoLineRec | undefined, pricesIncludeTax: boolean): number | null {
  if (line.amount === 0) return null; // free goods: nothing is charged, whatever rate is printed
  const paid = effectiveRate(line);
  if (paid === null) return null;
  if (!pricesIncludeTax || line.rateIncludesTax) return paid; // the latter already has GST taken out
  const taxRate = line.taxRate ?? poLine?.taxRate ?? 0;
  return paid / (1 + taxRate / 100);
}

export interface LinePair {
  invoiceIndex: number;
  poLine: PoLineRec | null;
  descriptionScore: number;
}

const sameUnit = (a: string | null, b: string) => {
  if (!a) return false;
  const stem = (u: string) => u.toLowerCase().replace(/[^a-z]/g, "").replace(/s$/, "");
  return stem(a) === stem(b);
};

/**
 * Pair each invoice line with its most likely PO line. Vendors describe items
 * in their own words ("Reefer transport BLR-MAA" vs "Refrigerated road
 * transport, Bengaluru–Chennai"), so description words are only one signal:
 * the same HSN code, the same unit and a unit price within 10% also count.
 * Each PO line is used at most once.
 */
export function pairLines(lines: ExtractedLine[], po: PoRec, pricesIncludeTax = false): LinePair[] {
  const scored: { i: number; pl: PoLineRec; score: number; desc: number }[] = [];
  lines.forEach((l, i) => {
    for (const pl of po.lines) {
      const desc = similarity(l.description, pl.description);
      const hsn = l.hsn && pl.hsn && l.hsn.replace(/\s/g, "") === pl.hsn ? 0.3 : 0;
      const unit = sameUnit(l.unit, pl.unit) ? 0.15 : 0;
      const rate = netRate(l, pl, pricesIncludeTax);
      const price = rate !== null && Math.abs(rate - pl.unitPrice) <= 0.1 * pl.unitPrice ? 0.25 : 0;
      scored.push({ i, pl, score: desc + hsn + unit + price, desc });
    }
  });
  scored.sort((a, b) => b.score - a.score);

  const usedInvoice = new Set<number>();
  const usedPo = new Set<string>();
  const pairs: LinePair[] = lines.map((_, i) => ({ invoiceIndex: i, poLine: null, descriptionScore: 0 }));
  for (const s of scored) {
    if (s.score < 0.4 || usedInvoice.has(s.i) || usedPo.has(s.pl.id)) continue;
    usedInvoice.add(s.i);
    usedPo.add(s.pl.id);
    pairs[s.i] = { invoiceIndex: s.i, poLine: s.pl, descriptionScore: s.desc };
  }
  return pairs;
}

const close = (a: number, b: number, rel = 0.005) => Math.abs(a - b) <= Math.max(0.01, rel * Math.abs(b));

/**
 * How well an invoice fits a PO, 0–1, with reasons. Used only when the
 * invoice quotes no PO. 75% from the line items, 25% from the amount.
 */
export function scorePoCandidate(
  lines: ExtractedLine[],
  subtotal: number | null,
  pricesIncludeTax: boolean,
  po: PoRec,
): { score: number; reasons: string[] } {
  const pairs = pairLines(lines, po, pricesIncludeTax);
  let lineScore = 0;
  let fullMatches = 0;
  for (const p of pairs) {
    if (!p.poLine) continue;
    const l = lines[p.invoiceIndex];
    const qtyOk = l.qty !== null && close(l.qty, p.poLine.qty);
    const rate = netRate(l, p.poLine, pricesIncludeTax);
    const priceOk = rate !== null && close(rate, p.poLine.unitPrice);
    lineScore += 0.4 * Math.min(1, p.descriptionScore) + 0.3 * +qtyOk + 0.3 * +priceOk;
    if (qtyOk && priceOk) fullMatches++;
  }
  const denom = Math.max(lines.length, po.lines.length, 1);
  lineScore /= denom;

  const amountScore = subtotal === null ? 0 : Math.max(0, 1 - Math.abs(subtotal - po.total) / po.total);
  const score = Math.round((0.75 * lineScore + 0.25 * amountScore) * 100) / 100;

  const matched = pairs.filter((p) => p.poLine).length;
  const reasons = [
    fullMatches
      ? `${fullMatches} of ${po.lines.length} PO line${po.lines.length > 1 ? "s" : ""} match on item, quantity and price`
      : matched
        ? `${matched} of ${po.lines.length} PO lines are similar items, but quantity or price differ`
        : "No line items in common",
    subtotal === null
      ? "Invoice subtotal unknown"
      : close(subtotal, po.total)
        ? "Amount equals the PO amount"
        : `Amount is ${((Math.abs(subtotal - po.total) / po.total) * 100).toFixed(1)}% off the PO amount`,
  ];
  return { score, reasons };
}
