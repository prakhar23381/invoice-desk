/**
 * Plain-English names for rule codes, for the UI (codes themselves appear
 * only as small tags). Shared by server and client.
 */
import type { RuleCode, Stage } from "../pipeline/types";

export const RULE_LABELS: Record<RuleCode, string> = {
  NOT_AN_INVOICE: "Not an invoice",
  PDF_UNREADABLE: "PDF can't be opened",
  EXTRACT_LOW_CONF: "Unsure reading",
  MATH_MISMATCH: "Amounts don't add up",
  MISSING_FIELD: "Required field missing",
  PAGES_MISSING: "Pages missing",
  ID_UNCERTAIN: "Bill number or GSTIN unclear",
  LINE_UNCHECKED: "Quantity or rate missing",
  CHANGED_BY_HAND: "Changed by hand",
  TAX_ID_INVALID: "GSTIN fails checksum",
  VENDOR_UNKNOWN: "Unknown vendor",
  VENDOR_INACTIVE: "Inactive vendor",
  VENDOR_TAX_ID_MISMATCH: "GSTIN differs from vendor master",
  VENDOR_BANK_CHANGED: "Bank details changed",
  PO_NOT_FOUND: "PO",
  PO_VENDOR_MISMATCH: "PO belongs to another vendor",
  PO_INFERRED: "PO not quoted; suggested",
  PO_CLOSED: "PO closed",
  PRICE_VARIANCE: "Price vs PO",
  LINE_NOT_ON_PO: "Item not on PO",
  QTY_OVER_RECEIVED: "Billed more than received",
  PO_OVERBILL: "PO overbilled",
  DUP_EXACT: "Duplicate",
  DUP_SUSPECT: "Possible duplicate",
  CURRENCY_MISMATCH: "Currency differs from PO",
  DATE_INVALID: "Date problem",
};

/** Short label for a check that passed (the code's name reads as a problem). */
export const RULE_PASS_LABELS: Partial<Record<RuleCode, string>> = {
  PO_NOT_FOUND: "PO found",
  DUP_EXACT: "Not a duplicate",
  MATH_MISMATCH: "Amounts add up",
  MISSING_FIELD: "Required fields present",
  PAGES_MISSING: "All pages present",
  LINE_UNCHECKED: "Every line has quantity and rate",
  CHANGED_BY_HAND: "No changes by hand",
  ID_UNCERTAIN: "Bill number and GSTIN read twice",
  EXTRACT_LOW_CONF: "Read with confidence",
  TAX_ID_INVALID: "GSTIN valid",
  VENDOR_UNKNOWN: "Known vendor",
  VENDOR_BANK_CHANGED: "Bank details match",
  PRICE_VARIANCE: "Prices match PO",
  QTY_OVER_RECEIVED: "Within goods received",
  PO_OVERBILL: "Within PO value",
  DATE_INVALID: "Dates valid",
  PO_CLOSED: "PO open",
  CURRENCY_MISMATCH: "Currency matches",
  LINE_NOT_ON_PO: "All items on PO",
};

export const ruleLabel = (code: string, result?: string) =>
  (result === "pass" ? RULE_PASS_LABELS[code as RuleCode] : undefined) ?? RULE_LABELS[code as RuleCode] ?? code;

export const STAGE_TITLES: Record<Stage, { title: string; ai?: boolean; what: string }> = {
  intake: { title: "Intake", what: "Fingerprint the file; seen before?" },
  read_pdf: { title: "Read the PDF", what: "Pages, text layer or scan" },
  extract: { title: "Extract fields", ai: true, what: "The model transcribes the invoice" },
  self_check: { title: "Self-check", what: "Arithmetic, dates, required fields" },
  vendor_match: { title: "Vendor match", what: "GSTIN, name, bank details" },
  po_match: { title: "PO match + validate", what: "PO, prices, receipts, billing, duplicates" },
  decide: { title: "Decide", what: "Fixed rules, no AI" },
  explain: { title: "Explain", ai: true, what: "Summary and vendor email" },
  output: { title: "Output & route", what: "Pay, review or reply" },
};
