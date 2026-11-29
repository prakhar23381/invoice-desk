"use client";
/**
 * Stage status icon: pending (dashed circle) → running (Carbon spinner) →
 * result. A pass draws its tick in; a warning or failure pulses once
 * (PLAN §8.5 #1).
 */
import { InlineLoading } from "@carbon/react";
import { CircleDash, ErrorFilled, WarningAltFilled, SkipForwardOutline } from "@carbon/icons-react";
import { motion } from "motion/react";
import { dur, ease } from "@/ui/motion";
import type { StepView } from "@/ui/run-types";
import styles from "./RunView.module.scss";

export function StepIcon({ status, animate }: { status: StepView["status"]; animate: boolean }) {
  if (status === "running") return <InlineLoading className={styles.stepSpinner} aria-label="Running" />;
  if (status === "pending") return <CircleDash size={20} className={styles.iconPending} aria-label="Pending" />;
  if (status === "skipped") return <SkipForwardOutline size={20} className={styles.iconPending} aria-label="Skipped" />;
  if (status === "done")
    return (
      <svg width={20} height={20} viewBox="0 0 20 20" aria-label="Done" role="img">
        <motion.circle
          cx={10}
          cy={10}
          r={9}
          fill="var(--cds-support-success)"
          initial={animate ? { scale: 0.6, opacity: 0 } : false}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: dur.moderate01, ease: ease.expressive }}
          style={{ transformOrigin: "10px 10px" }}
        />
        <motion.path
          d="M6 10.2 8.8 13 14 7.4"
          fill="none"
          stroke="var(--cds-icon-on-color)"
          strokeWidth={1.8}
          strokeLinecap="round"
          strokeLinejoin="round"
          initial={animate ? { pathLength: 0 } : false}
          animate={{ pathLength: 1 }}
          transition={{ duration: dur.moderate02, ease: ease.expressive, delay: animate ? 0.08 : 0 }}
        />
      </svg>
    );
  const Icon = status === "warn" ? WarningAltFilled : ErrorFilled;
  return (
    <motion.span
      className={styles.iconWrap}
      initial={animate ? { scale: 0.6 } : false}
      animate={animate ? { scale: [0.6, 1.18, 1] } : { scale: 1 }}
      transition={{ duration: dur.slow01, ease: ease.expressive }}
    >
      <Icon size={20} style={{ fill: status === "warn" ? "var(--cds-support-warning)" : "var(--cds-support-error)" }} aria-label={status === "warn" ? "Flagged" : "Failed"} />
    </motion.span>
  );
}
