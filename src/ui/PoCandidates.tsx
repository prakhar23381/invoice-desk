"use client";
/**
 * Ranked PO suggestions as cards (PLAN §8.5, Q13): match score, why it
 * scored that, and a one-click "Link this PO".
 */
import { Button } from "@carbon/react";
import { Link as LinkIcon } from "@carbon/icons-react";
import { motion } from "motion/react";
import type { PoCandidate } from "@/pipeline/types";
import { dur, ease } from "./motion";
import styles from "./Review.module.scss";

export function PoCandidates({
  candidates,
  onLink,
  busy,
  linkedPo,
}: {
  candidates: PoCandidate[];
  onLink?: (c: PoCandidate) => void;
  busy?: string | null;
  linkedPo?: string | null;
}) {
  if (!candidates.length) return null;
  const best = candidates[0].score;
  return (
    <div className={styles.candidates}>
      {candidates.map((c, i) => (
        <motion.div
          key={c.poId}
          className={`${styles.candidate} ${i === 0 && best >= 0.6 ? styles.candidateBest : ""}`}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: dur.moderate02, ease: ease.entrance, delay: i * 0.06 }}
        >
          <div className={styles.candidateHead}>
            <span className="mono">{c.poNumber}</span>
            {i === 0 && best >= 0.6 ? <span className={styles.bestLabel}>Best match</span> : null}
          </div>
          <div className={styles.score}>
            <span className={styles.scoreBar}>
              <motion.span
                initial={{ width: 0 }}
                animate={{ width: `${Math.round(c.score * 100)}%` }}
                transition={{ duration: dur.slow01, ease: ease.expressive, delay: 0.1 + i * 0.06 }}
                style={{ background: c.score >= 0.8 ? "var(--cds-support-success)" : c.score >= 0.5 ? "var(--cds-support-warning)" : "var(--cds-border-strong-01)" }}
              />
            </span>
            <span className="num">{c.score.toFixed(2)}</span>
          </div>
          <ul className={styles.candidateReasons}>
            {c.reasons.slice(0, 3).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          {onLink ? (
            <Button
              kind={i === 0 ? "secondary" : "tertiary"}
              size="sm"
              renderIcon={LinkIcon}
              disabled={!!busy || linkedPo === c.poId}
              onClick={() => onLink(c)}
              className={styles.linkBtn}
            >
              {busy === c.poId ? "Re-checking…" : linkedPo === c.poId ? "Linked" : "Link this PO"}
            </Button>
          ) : null}
        </motion.div>
      ))}
    </div>
  );
}
