/** Client-side shapes of the run API (GET /api/runs/:id), with the JSON columns typed. */
import type { Extraction } from "@/pipeline/extraction";
import type { PoCandidate, RuleOutcome, Stage, StepStatus } from "@/pipeline/types";
import type { RunDetail } from "@/server/runs";

export type Decision = "approve" | "hold" | "reject";

export interface StepView {
  id: string;
  stage: Stage;
  position: number;
  status: StepStatus;
  headline: string | null;
  outputJson: unknown;
  warnings: string[];
  rules: RuleOutcome[];
  ai: { provider: string; model: string; inputTokens?: number; outputTokens?: number; cached?: boolean } | null;
  durationMs: number | null;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface ReviewView {
  id: string;
  reviewer: string;
  action: "approve" | "reject" | "relink_po";
  fromDecision: Decision | null;
  toDecision: Decision;
  note: string;
  createdAt: string;
  details: { poNumber: string; decision: Decision; reasons: string[]; poRules: RuleOutcome[] } | null;
}

/** JSON-serialised run detail. */
export type RunView = Omit<
  RunDetail,
  "steps" | "reviews" | "poCandidates" | "vendorEmail" | "createdAt" | "startedAt" | "finishedAt" | "reviewedAt" | "decision" | "finalDecision"
> & {
  steps: StepView[];
  reviews: ReviewView[];
  poCandidates: PoCandidate[];
  vendorEmail: { subject: string; body: string } | null;
  decision: Decision | null;
  finalDecision: Decision | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  reviewedAt: string | null;
};

export type { Extraction, RuleOutcome, PoCandidate };

export interface PoMatchOut {
  po: { id: string; poNumber: string; total: number; status: string } | null;
  method: "exact" | "normalised" | "inferred" | "manual" | null;
  candidates: PoCandidate[];
  lineChecks: { description: string; poLine: string | null; qty: number | null; poQty: number | null; received: number | null; netRate: number | null; poRate: number | null }[];
  billing: { poTotal: number; billedBefore: number; thisInvoice: number; afterThis: number; overPct: number } | null;
}
