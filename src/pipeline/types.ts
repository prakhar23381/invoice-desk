/**
 * Shared types for the invoice pipeline.
 *
 * The pipeline is nine stages (see PLAN.md §2). Every stage produces a
 * StepRecord; checking stages also produce RuleOutcomes, which the decide
 * stage turns into approve / hold / reject.
 */
import type { RuleSettings } from "../lib/settings";
import type { Extraction } from "./extraction";

export const STAGES = [
  "intake",
  "read_pdf",
  "extract",
  "self_check",
  "vendor_match",
  "po_match",
  "decide",
  "explain",
  "output",
] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_LABELS: Record<Stage, string> = {
  intake: "Intake",
  read_pdf: "Read the PDF",
  extract: "Extract fields",
  self_check: "Self-check",
  vendor_match: "Vendor match",
  po_match: "PO match + validate",
  decide: "Decide",
  explain: "Explain",
  output: "Output & route",
};

export type Decision = "approve" | "hold" | "reject";
export type StepStatus = "pending" | "running" | "done" | "warn" | "failed" | "skipped";

/** What a broken rule does to the decision. "note" = approve, but tell the reviewer. */
export type RuleAction = "none" | "note" | "hold" | "reject";

export type RuleCode =
  | "NOT_AN_INVOICE"
  | "PDF_UNREADABLE"
  | "EXTRACT_LOW_CONF"
  | "MATH_MISMATCH"
  | "MISSING_FIELD"
  | "PAGES_MISSING"
  | "ID_UNCERTAIN"
  | "LINE_UNCHECKED"
  | "CHANGED_BY_HAND"
  | "TAX_ID_INVALID"
  | "VENDOR_UNKNOWN"
  | "VENDOR_INACTIVE"
  | "VENDOR_TAX_ID_MISMATCH"
  | "VENDOR_BANK_CHANGED"
  | "PO_NOT_FOUND"
  | "PO_VENDOR_MISMATCH"
  | "PO_INFERRED"
  | "PO_CLOSED"
  | "PRICE_VARIANCE"
  | "LINE_NOT_ON_PO"
  | "QTY_OVER_RECEIVED"
  | "PO_OVERBILL"
  | "DUP_EXACT"
  | "DUP_SUSPECT"
  | "CURRENCY_MISMATCH"
  | "DATE_INVALID";

export interface RuleOutcome {
  code: RuleCode;
  result: "pass" | "warn" | "fail";
  action: RuleAction;
  /** One plain-English sentence a reviewer can act on. */
  message: string;
  /** Numbers and records behind the message, for the audit trail. */
  evidence?: Record<string, unknown>;
}

export interface StepRecord<Out = unknown> {
  stage: Stage;
  position: number;
  status: StepStatus;
  startedAt: Date;
  finishedAt: Date;
  durationMs: number;
  /** Short line for the live run view ("Read 3 line items with gemini-3.6-flash"). */
  headline: string;
  output: Out;
  warnings: string[];
  rules: RuleOutcome[];
  /** Model usage, for AI stages. */
  ai?: { provider: string; model: string; inputTokens?: number; outputTokens?: number; cached?: boolean };
}

// ---------- reference data (vendor master, POs, history) ----------

export interface VendorRec {
  id: string;
  name: string;
  aliases: string[];
  taxId: string | null;
  email: string | null;
  bankName: string | null;
  bankAccount: string | null;
  bankIfsc: string | null;
  paymentTermsDays: number;
  active: boolean;
}

export interface PoLineRec {
  id: string;
  lineNo: number;
  sku: string | null;
  hsn: string | null;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  taxRate: number;
  /** Sum of goods receipts against this line. */
  qtyReceived: number;
}

export interface PoRec {
  id: string;
  poNumber: string;
  vendorId: string;
  currency: string;
  total: number;
  status: "open" | "closed";
  issuedAt: Date;
  lines: PoLineRec[];
}

export interface PriorInvoice {
  id: string;
  vendorId: string | null;
  poId: string | null;
  invoiceNumber: string | null;
  invoiceNumberNorm: string | null;
  invoiceDate: Date | null;
  subtotal: number | null;
  total: number | null;
  fileHash: string | null;
  status: "approved" | "held" | "rejected" | "overridden" | null;
}

/**
 * Everything the checks compare an invoice against. Loaded once per run;
 * at demo scale (tens of records) that is simpler than per-check queries.
 */
export interface ReferenceData {
  vendors: VendorRec[];
  purchaseOrders: PoRec[];
  priorInvoices: PriorInvoice[];
}

// ---------- pipeline input / output ----------

export interface PipelineInput {
  file: Buffer;
  fileName: string;
}

/** Saved extraction results, keyed by file hash (demo safety and cheaper evals). */
export interface ExtractionCache {
  get(fileHash: string): Promise<Extraction | null>;
  set(fileHash: string, extraction: Extraction): Promise<void>;
}

export interface PipelineDeps {
  reference: ReferenceData;
  settings: RuleSettings;
  /** "Today", injectable so date checks are repeatable. */
  now?: Date;
  /** Used when present; read-through unless `forceFresh`. */
  cache?: ExtractionCache;
  /** Ignore cached extractions (still writes fresh ones to the cache). */
  forceFresh?: boolean;
  /** Skip the AI explanation and use the template text (fast evals). */
  skipAiExplain?: boolean;
}

export interface PipelineHooks {
  onStepStart?: (stage: Stage, position: number) => void | Promise<void>;
  onStepDone?: (step: StepRecord) => void | Promise<void>;
}

export interface PoCandidate {
  poId: string;
  poNumber: string;
  score: number;
  /** Why it scored what it did, e.g. "2 of 2 lines match on item, qty and price". */
  reasons: string[];
}

export interface RunResult {
  decision: Decision;
  /** Codes of every rule with an action other than "none", most severe first. */
  reasons: RuleCode[];
  rules: RuleOutcome[];
  steps: StepRecord[];
  fileHash: string;
  extraction: Extraction | null;
  vendorId: string | null;
  vendorName: string | null;
  matchedPo: { id: string; poNumber: string; method: "exact" | "normalised" | "inferred" | "manual" } | null;
  poCandidates: PoCandidate[];
  summary: string;
  reviewerQuestion: string | null;
  vendorEmail: { subject: string; body: string } | null;
  route: "ready_to_pay" | "review_queue" | "vendor_email";
  durationMs: number;
  tokens: { input: number; output: number };
}
