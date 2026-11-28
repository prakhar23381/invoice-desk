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
