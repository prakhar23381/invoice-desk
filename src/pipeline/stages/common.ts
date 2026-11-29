import type { RuleAction, RuleCode, RuleOutcome, StepRecord, StepStatus } from "../types";

/** What a stage function returns; the runner adds timing and position. */
export type StageResult<Out> = Pick<StepRecord<Out>, "headline" | "output"> &
  Partial<Pick<StepRecord<Out>, "warnings" | "rules" | "ai" | "status">>;

export const pass = (code: RuleCode, message: string, evidence?: Record<string, unknown>): RuleOutcome => ({
  code,
  result: "pass",
  action: "none",
  message,
  evidence,
});

export const broken = (
  code: RuleCode,
  action: Exclude<RuleAction, "none">,
  message: string,
  evidence?: Record<string, unknown>,
): RuleOutcome => ({
  code,
  result: action === "note" ? "warn" : "fail",
  action,
  message,
  evidence,
});

/** done if every rule passed, warn if anything needs attention, failed if anything rejects. */
export function statusFor(rules: RuleOutcome[]): StepStatus {
  if (rules.some((r) => r.action === "reject")) return "failed";
  if (rules.some((r) => r.action !== "none")) return "warn";
  return "done";
}

export const DAY_MS = 86_400_000;

/** "2026-11-19" → Date at midnight IST; null if unparseable. */
export function parseIsoDate(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00+05:30`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const fmtDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

export const mask = (acct: string) => (acct.length > 4 ? `…${acct.slice(-4)}` : acct);
