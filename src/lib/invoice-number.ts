/**
 * Canonical form of an invoice number for duplicate checks: uppercase, split
 * into letter and digit groups, drop leading zeros from digit groups.
 *
 *   "ACM/2026/0542" → "ACM-2026-542"
 *   "ACM-2026-542"  → "ACM-2026-542"
 *   "inv 00042"     → "INV-42"
 */
export function normaliseInvoiceNumber(raw: string): string {
  const groups = raw.toUpperCase().match(/[A-Z]+|\d+/g) ?? [];
  return groups.map((g) => (/^\d+$/.test(g) ? g.replace(/^0+(?=\d)/, "") : g)).join("-");
}

/**
 * The same number with letters that are easily misread as digits turned into
 * those digits, so "BG-25-I040275" and "BG-25-1040275" compare equal. Only for
 * suspecting a duplicate, never for deciding one.
 */
export function lookalikeKey(raw: string): string {
  const digits: Record<string, string> = { I: "1", L: "1", O: "0", Q: "0", S: "5", B: "8", Z: "2" };
  const parts = raw.toUpperCase().match(/[A-Z0-9]+/g) ?? [];
  return parts.map((p) => p.replace(/[ILOQSBZ]/g, (c) => digits[c]).replace(/^0+(?=\d)/, "")).join("");
}
