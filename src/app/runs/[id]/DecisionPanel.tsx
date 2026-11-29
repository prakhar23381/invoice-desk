"use client";
/**
 * The decision builds up as the checks finish (PLAN §8.5 #3): each rule
 * slides in as a tag that fills with its result colour; when the Decide
 * stage is revealed, the panel settles into Approve / Hold / Reject.
 */
import { AnimatePresence, motion } from "motion/react";
import { ruleLabel } from "@/lib/rule-labels";
import { dur, ease } from "@/ui/motion";
import type { Decision, RuleOutcome } from "@/ui/run-types";
import { DECISION, StatusIcon, TONE_COLOR, ruleTone } from "@/ui/status";
import styles from "./RunView.module.scss";

const SEVERITY = { reject: 0, hold: 1, note: 2, none: 3 } as const;

export function DecisionPanel({
  rules,
  decision,
  finalDecision,
  settled,
  failed,
  running,
}: {
  rules: RuleOutcome[];
  decision: Decision | null;
  finalDecision: Decision | null;
  settled: boolean;
  failed: boolean;
  running: boolean;
}) {
  const d = settled && decision ? DECISION[decision] : null;
  const blocking = [...rules].filter((r) => r.action !== "none").sort((a, b) => SEVERITY[a.action] - SEVERITY[b.action]);
  const lead = blocking[0];

  return (
    <motion.section
      className={styles.decision}
      animate={{ borderColor: d ? TONE_COLOR[d.tone] : "var(--cds-border-subtle-01)" }}
      transition={{ duration: dur.moderate02, ease: ease.expressive }}
      aria-live="polite"
    >
      <div className={styles.decisionHead}>
        <span className={styles.decisionLabel}>Decision</span>
        <span className={styles.decisionCount}>
          {rules.length} check{rules.length === 1 ? "" : "s"}
          {blocking.length ? ` · ${blocking.length} flagged` : ""}
        </span>
      </div>

      <AnimatePresence mode="wait" initial={false}>
        {d ? (
          <motion.div
            key="verdict"
            className={styles.verdict}
            initial={{ opacity: 0, scale: 0.98, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{ duration: dur.slow01, ease: ease.expressive }}
          >
            <StatusIcon tone={d.tone} size={32} />
            <div>
              <div className={styles.verdictTitle}>
                {d.label}
                <span className={styles.route}>→ {d.route}</span>
              </div>
              <p className={styles.verdictReason}>{lead ? lead.message : "Every check passed."}</p>
              {finalDecision && finalDecision !== decision ? (
                <p className={styles.override}>
                  Reviewer decision: <strong>{DECISION[finalDecision].past}</strong> (automatic decision kept on record)
                </p>
              ) : finalDecision ? (
                <p className={styles.override}>Confirmed by a reviewer.</p>
              ) : null}
            </div>
          </motion.div>
        ) : (
          <motion.p key="wait" className={styles.decisionWaiting} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            {failed ? "The run stopped before a decision." : running ? "Waiting for the checks…" : "No checks yet."}
          </motion.p>
        )}
      </AnimatePresence>

      <ul className={styles.ruleTags}>
        <AnimatePresence initial={false}>
          {rules.map((r, i) => {
            const tone = ruleTone(r);
            return (
              <motion.li
                key={`${r.code}-${i}`}
                className={styles.ruleTag}
                title={r.message}
                initial={{ opacity: 0, x: -8, backgroundColor: "var(--cds-layer-02)" }}
                animate={{
                  opacity: 1,
                  x: 0,
                  backgroundColor: tone === "success" ? "var(--cds-layer-02)" : `color-mix(in srgb, ${TONE_COLOR[tone]} 16%, var(--cds-layer-01))`,
                }}
                transition={{ duration: dur.moderate02, ease: ease.entrance, delay: (i % 6) * 0.05 }}
              >
                <StatusIcon tone={tone} size={14} />
                {ruleLabel(r.code, r.result)}
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
    </motion.section>
  );
}
