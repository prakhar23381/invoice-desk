"use client";
/** Small numeric badge whose number rolls up or down when it changes. */
import { AnimatePresence, motion } from "motion/react";
import { dur, ease } from "./motion";
import styles from "./AppShell.module.scss";

export function CountBadge({ count }: { count: number | null }) {
  if (!count) return null;
  return (
    <span className={styles.badge} aria-label={`${count} waiting`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={count}
          initial={{ y: 8, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: -8, opacity: 0 }}
          transition={{ duration: dur.moderate01, ease: ease.productive }}
          className="num"
        >
          {count}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}
