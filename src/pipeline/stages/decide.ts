/**
 * Stage 7 — Decide. Fixed priority, no AI:
 *   any rule that rejects → reject
 *   else any rule that holds → hold
 *   else → approve (with notes, if any)
 */
import type { Decision, RuleAction, RuleCode, RuleOutcome } from "../types";
import type { StageResult } from "./common";

export interface DecideOutput {
  decision: Decision;
  reasons: RuleCode[];
  counts: { passed: number; notes: number; holds: number; rejects: number };
}

const SEVERITY: Record<RuleAction, number> = { reject: 3, hold: 2, note: 1, none: 0 };

export function decide(rules: RuleOutcome[]): StageResult<DecideOutput> {
  const flagged = rules.filter((r) => r.action !== "none").sort((a, b) => SEVERITY[b.action] - SEVERITY[a.action]);
  const reasons = [...new Set(flagged.map((r) => r.code))];
  const decision: Decision = flagged.some((r) => r.action === "reject")
    ? "reject"
    : flagged.some((r) => r.action === "hold")
      ? "hold"
      : "approve";

  const counts = {
    passed: rules.filter((r) => r.action === "none").length,
    notes: rules.filter((r) => r.action === "note").length,
    holds: rules.filter((r) => r.action === "hold").length,
    rejects: rules.filter((r) => r.action === "reject").length,
  };

  const label = { approve: "Approve", hold: "Hold for review", reject: "Reject" }[decision];
  return {
    headline: `${label}${reasons.length ? ` — ${reasons.join(", ")}` : ` — all ${counts.passed} checks passed`}`,
    status: decision === "approve" ? (counts.notes ? "warn" : "done") : decision === "hold" ? "warn" : "failed",
    output: { decision, reasons, counts },
  };
}
