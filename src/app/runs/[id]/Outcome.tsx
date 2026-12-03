"use client";
/** After the run: the AI summary, the vendor email draft (copy only; sending is out of scope), and review history. */
import { CopyButton } from "@carbon/react";
import { Email, UserAvatar } from "@carbon/icons-react";
import { motion } from "motion/react";
import { dateShort, timeShort } from "@/ui/format";
import { dur, ease } from "@/ui/motion";
import type { RunView } from "@/ui/run-types";
import { DECISION, StatusIcon } from "@/ui/status";
import styles from "./RunView.module.scss";
import { InfoTip } from "@/ui/InfoTip";

const fade = (i: number) => ({
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: dur.moderate02, ease: ease.entrance, delay: i * 0.08 },
});

export function Outcome({ run, aiExplained }: { run: RunView; aiExplained: boolean }) {
  return (
    <div className={styles.outcome}>
      {run.summary ? (
        <motion.section className={styles.card} {...fade(0)}>
          <h3 className={styles.cardTitle}>
            {aiExplained ? "AI summary" : "Summary"}
            <InfoTip>
              {aiExplained
                ? "Written by the AI from the rule results, after the decision was made. It can't change the decision."
                : "A plain template: the AI summary wasn't available for this run. The decision is unaffected."}
            </InfoTip>
          </h3>
          <p className={styles.summary}>{run.summary}</p>
        </motion.section>
      ) : null}

      {run.vendorEmail ? (
        <motion.section className={styles.card} {...fade(1)}>
          <div className={styles.emailHead}>
            <h3 className={styles.cardTitle}>
              <Email size={16} /> Draft email to the vendor
              <InfoTip>Copy it and send it from your own mail client. This app doesn&rsquo;t send email.</InfoTip>
            </h3>
            <CopyButton
              iconDescription="Copy email"
              feedback="Copied"
              onClick={() => navigator.clipboard.writeText(`Subject: ${run.vendorEmail!.subject}\n\n${run.vendorEmail!.body}`)}
            />
          </div>
          <p className={styles.emailSubject}>Subject: {run.vendorEmail.subject}</p>
          <pre className={styles.emailBody}>{run.vendorEmail.body}</pre>
        </motion.section>
      ) : null}

      {run.reviews.length ? (
        <motion.section className={styles.card} {...fade(2)}>
          <h3 className={styles.cardTitle}>Review history</h3>
          <ol className={styles.history}>
            <li>
              <StatusIcon tone={DECISION[run.decision!].tone} size={16} />
              <div>
                <strong>Automatic decision: {DECISION[run.decision!].past}</strong>
                <span className={styles.historyMeta}>{run.finishedAt ? `${dateShort(run.finishedAt)}, ${timeShort(run.finishedAt)}` : ""}</span>
              </div>
            </li>
            {run.reviews.map((r) => (
              <li key={r.id}>
                <UserAvatar size={16} />
                <div>
                  <strong>
                    {r.reviewer}:{" "}
                    {r.action === "relink_po" ? `linked ${r.details?.poNumber}, re-check → ${DECISION[r.toDecision].past.toLowerCase()}` : DECISION[r.toDecision].past.toLowerCase()}
                  </strong>
                  <span className={styles.historyMeta}>
                    {dateShort(r.createdAt)}, {timeShort(r.createdAt)}
                  </span>
                  <p className={styles.historyNote}>&ldquo;{r.note}&rdquo;</p>
                </div>
              </li>
            ))}
          </ol>
        </motion.section>
      ) : null}
    </div>
  );
}
