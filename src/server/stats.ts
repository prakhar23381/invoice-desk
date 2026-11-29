/** Figures for the dashboard, computed from finished runs. */
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { ruleLabel } from "../lib/rule-labels";
import { failStaleRuns } from "./runs";

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const istDay = (d: Date) => new Date(d.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10);

export async function getStats(days = 14) {
  await failStaleRuns();
  const all = await db().select().from(schema.runs).where(eq(schema.runs.status, "done"));
  // Headline figures count live runs only; the chart and hold reasons also
  // include imported history (labelled as such in the UI).
  const runs = all.filter((r) => r.source !== "history");
  const total = (r: (typeof runs)[number]) => (r.invoiceTotal === null ? 0 : Number(r.invoiceTotal));
  const final = (r: (typeof runs)[number]) => r.finalDecision ?? r.decision;

  const waiting = runs.filter((r) => r.decision === "hold" && !r.finalDecision);
  const rejected = runs.filter((r) => final(r) === "reject");
  const durations = runs.map((r) => r.durationMs).filter((x): x is number => x !== null);

  // Decisions per day (automatic decision), last `days` days including today.
  const today = new Date();
  const perDay = Array.from({ length: days }, (_, i) => {
    const day = istDay(new Date(today.getTime() - (days - 1 - i) * 86_400_000));
    const onDay = all.filter((r) => istDay(r.createdAt) === day);
    return {
      day,
      approve: onDay.filter((r) => r.decision === "approve").length,
      hold: onDay.filter((r) => r.decision === "hold").length,
      reject: onDay.filter((r) => r.decision === "reject").length,
    };
  });

  // Why invoices were held (every hold reason of every held run).
  const reasonCounts = new Map<string, number>();
  for (const r of all.filter((x) => x.decision === "hold"))
    for (const code of r.decisionReasons) reasonCounts.set(code, (reasonCounts.get(code) ?? 0) + 1);
  const holdReasons = [...reasonCounts.entries()]
    .map(([code, count]) => ({ code, label: ruleLabel(code), count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return {
    processed: runs.length,
    autoApproved: runs.filter((r) => r.decision === "approve").length,
    autoApprovedPct: runs.length ? runs.filter((r) => r.decision === "approve").length / runs.length : null,
    waiting: { count: waiting.length, value: waiting.reduce((s, r) => s + total(r), 0) },
    rejected: { count: rejected.length, value: rejected.reduce((s, r) => s + total(r), 0) },
    valueProcessed: runs.reduce((s, r) => s + total(r), 0),
    avgDurationMs: durations.length ? durations.reduce((a, b) => a + b, 0) / durations.length : null,
    perDay,
    holdReasons,
    importedRuns: all.length - runs.length,
  };
}
export type Stats = Awaited<ReturnType<typeof getStats>>;
