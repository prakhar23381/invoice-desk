/**
 * Imported history for the dashboard: invoices handled before Invoice Desk
 * existed, spread over the last two weeks so the "decisions per day" chart
 * has something to show. Clearly labelled in the UI ("Imported"), they have
 * no step record and no PDF.
 *
 * They are NOT added to the invoices table, so they never affect duplicate
 * or billed-so-far checks for the demo invoices, and the dashboard's headline
 * figures count live runs only.
 */
import type { RuleCode } from "../../src/pipeline/types";

export interface HistoryRun {
  daysAgo: number;
  /** IST hour of day, for a plausible spread. */
  hour: number;
  vendor: string;
  fileName: string;
  invoiceNumber: string;
  poNumber: string;
  total: number;
  decision: "approve" | "hold" | "reject";
  reasons: RuleCode[];
  /** What a reviewer did with a hold. */
  finalDecision?: "approve" | "reject";
  durationMs: number;
}

export const HISTORY_RUNS: HistoryRun[] = [
  { daysAgo: 13, hour: 10, vendor: "acme", fileName: "acme_inv_0461.pdf", invoiceNumber: "ACM/2026/0461", poNumber: "PO-2026-0398", total: 47200, decision: "approve", reasons: [], durationMs: 12400 },
  { daysAgo: 13, hour: 15, vendor: "bharat", fileName: "bharat_office_BOS-1342.pdf", invoiceNumber: "BOS/1342/26-27", poNumber: "PO-2026-0405", total: 18880, decision: "approve", reasons: ["PRICE_VARIANCE"], durationMs: 11800 },
  { daysAgo: 12, hour: 11, vendor: "coastal", fileName: "coastal_coldchain_CCL-INV-1171.pdf", invoiceNumber: "CCL/INV/1171", poNumber: "PO-2026-0377", total: 112000, decision: "approve", reasons: [], durationMs: 13900 },
  { daysAgo: 11, hour: 9, vendor: "deccan", fileName: "deccan_chem_DIC-0874.pdf", invoiceNumber: "DIC/26-27/0874", poNumber: "PO-2026-0355", total: 88500, decision: "hold", reasons: ["PO_INFERRED"], finalDecision: "approve", durationMs: 15200 },
  { daysAgo: 11, hour: 16, vendor: "horizon", fileName: "horizon_it_HZN-0952.pdf", invoiceNumber: "HZN/0952", poNumber: "PO-2026-0426", total: 59000, decision: "approve", reasons: [], durationMs: 10600 },
  { daysAgo: 10, hour: 12, vendor: "evergreen", fileName: "evergreen_bill_0039.pdf", invoiceNumber: "EAP/039", poNumber: "PO-2026-0430", total: 64250, decision: "hold", reasons: ["MATH_MISMATCH"], finalDecision: "approve", durationMs: 17300 },
  { daysAgo: 9, hour: 10, vendor: "acme", fileName: "acme_inv_0498.pdf", invoiceNumber: "ACM/2026/0498", poNumber: "PO-2026-0412", total: 35400, decision: "approve", reasons: [], durationMs: 12100 },
  { daysAgo: 9, hour: 14, vendor: "ganga", fileName: "ganga_steel_GSF-2544.pdf", invoiceNumber: "GSF/25-26/2544", poNumber: "PO-2026-0399", total: 141600, decision: "hold", reasons: ["QTY_OVER_RECEIVED"], finalDecision: "reject", durationMs: 14800 },
  { daysAgo: 8, hour: 11, vendor: "fortune", fileName: "fortune_facility_FFS-1098.pdf", invoiceNumber: "FFS/1098", poNumber: "PO-2026-0418", total: 100300, decision: "approve", reasons: [], durationMs: 11200 },
  { daysAgo: 8, hour: 17, vendor: "bharat", fileName: "bharat_office_BOS-1377.pdf", invoiceNumber: "BOS/1377/26-27", poNumber: "PO-2026-0405", total: 9440, decision: "approve", reasons: [], durationMs: 10900 },
  { daysAgo: 7, hour: 10, vendor: "coastal", fileName: "coastal_coldchain_CCL-INV-1203.pdf", invoiceNumber: "CCL/INV/1203", poNumber: "PO-2026-0377", total: 56000, decision: "approve", reasons: [], durationMs: 12800 },
  { daysAgo: 6, hour: 12, vendor: "acme", fileName: "acme_inv_0512.pdf", invoiceNumber: "ACM/2026/0512", poNumber: "PO-2026-0412", total: 47200, decision: "reject", reasons: ["DUP_EXACT"], durationMs: 11500 },
  { daysAgo: 6, hour: 15, vendor: "deccan", fileName: "deccan_chem_DIC-0902.pdf", invoiceNumber: "DIC/26-27/0902", poNumber: "PO-2026-0421", total: 76700, decision: "approve", reasons: [], durationMs: 13300 },
  { daysAgo: 5, hour: 9, vendor: "horizon", fileName: "horizon_it_HZN-0967.pdf", invoiceNumber: "HZN/0967", poNumber: "PO-2026-0426", total: 59000, decision: "hold", reasons: ["DUP_SUSPECT"], finalDecision: "approve", durationMs: 12900 },
  { daysAgo: 4, hour: 11, vendor: "evergreen", fileName: "evergreen_bill_0043.pdf", invoiceNumber: "EAP/043", poNumber: "PO-2026-0430", total: 38900, decision: "approve", reasons: [], durationMs: 16100 },
  { daysAgo: 4, hour: 16, vendor: "bharat", fileName: "bharat_office_BOS-1401.pdf", invoiceNumber: "BOS/1401/26-27", poNumber: "PO-2026-0405", total: 21240, decision: "hold", reasons: ["PRICE_VARIANCE"], finalDecision: "approve", durationMs: 11700 },
  { daysAgo: 3, hour: 10, vendor: "acme", fileName: "acme_inv_0533.pdf", invoiceNumber: "ACM/2026/0533", poNumber: "PO-2026-0412", total: 23600, decision: "approve", reasons: [], durationMs: 12300 },
  { daysAgo: 3, hour: 13, vendor: "fortune", fileName: "fortune_facility_FFS-1110.pdf", invoiceNumber: "FFS/1110", poNumber: "PO-2026-0418", total: 100300, decision: "approve", reasons: [], durationMs: 10800 },
  { daysAgo: 2, hour: 11, vendor: "coastal", fileName: "coastal_coldchain_CCL-INV-1239.pdf", invoiceNumber: "CCL/INV/1239", poNumber: "PO-2026-0377", total: 84000, decision: "hold", reasons: ["PO_OVERBILL"], finalDecision: "approve", durationMs: 14100 },
  { daysAgo: 1, hour: 10, vendor: "deccan", fileName: "deccan_chem_DIC-0925.pdf", invoiceNumber: "DIC/26-27/0925", poNumber: "PO-2026-0355", total: 51920, decision: "approve", reasons: [], durationMs: 12600 },
  { daysAgo: 1, hour: 15, vendor: "ganga", fileName: "ganga_steel_GSF-2590.pdf", invoiceNumber: "GSF/25-26/2590", poNumber: "PO-2026-0399", total: 70800, decision: "approve", reasons: [], durationMs: 13700 },
];
