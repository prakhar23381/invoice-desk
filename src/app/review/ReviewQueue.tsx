"use client";
/**
 * The clerk's to-do list: held invoices that no one has reviewed yet, each
 * with the question to answer and the review actions. A resolved card folds
 * out of the list (PLAN §8.5 #8).
 */
import { Button, SkeletonPlaceholder } from "@carbon/react";
import { ArrowRight, CheckmarkOutline } from "@carbon/icons-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useState } from "react";
import { ruleLabel } from "@/lib/rule-labels";
import type { PoCandidate } from "@/pipeline/types";
import { usePoll } from "@/ui/api";
import { relativeTime, rupees } from "@/ui/format";
import { dur, ease } from "@/ui/motion";
import { Page } from "@/ui/Page";
import { ReviewPanel } from "@/ui/ReviewPanel";
import { StatusIcon } from "@/ui/status";
import styles from "./ReviewQueue.module.scss";

interface Held {
  id: string;
  fileName: string;
  vendorName: string | null;
  invoiceNumber: string | null;
  invoiceTotal: number | null;
  poNumber: string | null;
  decisionReasons: string[];
  reviewerQuestion: string | null;
  poCandidates: PoCandidate[];
  summary: string | null;
  createdAt: string;
}

export function ReviewQueue() {
  const { data, refresh } = usePoll<{ runs: Held[] }>("/api/runs?needsReview=1&limit=200", 5000);
  const [resolved, setResolved] = useState<Set<string>>(new Set());
  const items = (data?.runs ?? []).filter((r) => !resolved.has(r.id));

  return (
    <Page
      title="Review queue"
      description="Invoices held for a person to decide."
      info="Answer the question on each invoice, then approve, reject or link the right PO. A note is required. The automatic decision stays on record next to yours."
    >
      {!data ? (
        <div className={styles.list}>
          {[0, 1].map((i) => (
            <SkeletonPlaceholder key={i} className={styles.skeleton} />
          ))}
        </div>
      ) : null}

      <ul className={styles.list}>
        <AnimatePresence initial={false}>
          {items.map((r, i) => (
            <motion.li
              key={r.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: dur.moderate02, ease: ease.entrance, delay: i * 0.05 } }}
              exit={{ opacity: 0, height: 0, marginBottom: 0, transition: { duration: dur.moderate02, ease: ease.exit } }}
              className={styles.item}
            >
              <div className={styles.card}>
                <header className={styles.head}>
                  <div>
                    <h2 className={styles.vendor}>{r.vendorName ?? r.fileName}</h2>
                    <p className={styles.meta}>
                      <span className="mono">{r.invoiceNumber ?? "—"}</span>
                      <span className="num">{rupees(r.invoiceTotal)}</span>
                      {r.poNumber ? <span className="mono">{r.poNumber}</span> : null}
                      <span>{relativeTime(r.createdAt)}</span>
                    </p>
                  </div>
                  <div className={styles.reasons}>
                    {r.decisionReasons.map((c) => (
                      <span key={c} className={styles.reason}>
                        <StatusIcon tone="warning" size={14} /> {ruleLabel(c)}
                      </span>
                    ))}
                    <Button as={Link} href={`/runs/${r.id}`} kind="ghost" size="sm" renderIcon={ArrowRight}>
                      Open run
                    </Button>
                  </div>
                </header>
                <ReviewPanel
                  compact
                  run={{ ...r, invoiceNumber: r.invoiceNumber, vendorName: r.vendorName }}
                  onDone={(u) => {
                    if (u.finalDecision && u.finalDecision !== "hold") setResolved((s) => new Set(s).add(r.id));
                    void refresh();
                  }}
                />
              </div>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>

      <AnimatePresence>
        {data && !items.length ? (
          <motion.div
            className={styles.empty}
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: dur.slow01, ease: ease.expressive }}
          >
            <CheckmarkOutline size={32} />
            <h2>Nothing waiting for review</h2>
            <p>Held invoices appear here with the question to answer.</p>
            <Button as={Link} href="/new" kind="tertiary" size="sm">
              Run an invoice
            </Button>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </Page>
  );
}
