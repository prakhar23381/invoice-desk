"use client";
/**
 * Paces the live view (PLAN §8.5 #4): stages are revealed in order, each
 * visible at least MIN_STAGE_MS, even when the server finished them sooner
 * (a cached reading completes stages 1–7 in under a second).
 *
 * `live` is false for a run that was already finished when the page opened:
 * that's the run detail / audit view, shown all at once.
 */
import { useEffect, useState } from "react";
import { MIN_STAGE_MS } from "@/ui/motion";
import type { StepView } from "@/ui/run-types";

const FINISHED = new Set(["done", "warn", "failed", "skipped"]);

export function useStagedReveal(steps: StepView[] | undefined, live: boolean | null) {
  const [paced, setPaced] = useState(0);

  let finishedPrefix = 0;
  while (steps && finishedPrefix < steps.length && FINISHED.has(steps[finishedPrefix].status)) finishedPrefix++;

  useEffect(() => {
    if (!live || paced >= finishedPrefix) return;
    const t = setTimeout(() => setPaced((r) => r + 1), MIN_STAGE_MS);
    return () => clearTimeout(t);
  }, [live, paced, finishedPrefix]);

  const revealed = live ? Math.min(paced, finishedPrefix) : finishedPrefix;

  /** What each stage should display right now. */
  const displayStatus = (i: number): StepView["status"] => {
    if (!steps) return "pending";
    if (i < revealed) return steps[i].status;
    if (i === revealed && (steps[i].status !== "pending" || (i > 0 && FINISHED.has(steps[i - 1].status)))) return "running";
    return "pending";
  };

  return { revealed, displayStatus, isLive: live === true, allRevealed: !!steps && revealed >= steps.length };
}
