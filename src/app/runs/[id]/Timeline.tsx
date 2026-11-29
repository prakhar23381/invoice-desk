"use client";
/** The nine stages, revealed in order, each with its headline and details. */
import { CodeSnippet, Tag } from "@carbon/react";
import { ChevronDown } from "@carbon/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";
import { STAGE_TITLES, ruleLabel } from "@/lib/rule-labels";
import { rupees, seconds } from "@/ui/format";
import { dur, ease } from "@/ui/motion";
import type { Extraction, PoMatchOut, StepView } from "@/ui/run-types";
import { StatusIcon, ruleTone } from "@/ui/status";
import { FieldList } from "./FieldList";
import { StepIcon } from "./StepIcon";
import styles from "./RunView.module.scss";

export function Timeline({
  steps,
  displayStatus,
  isLive,
  onHoverField,
}: {
  steps: StepView[];
  displayStatus: (i: number) => StepView["status"];
  isLive: boolean;
  onHoverField: (needles: string[]) => void;
}) {
  return (
    <ol className={styles.timeline}>
      {steps.map((s, i) => (
        <StepRow key={s.stage} step={s} status={displayStatus(i)} isLive={isLive} last={i === steps.length - 1} onHoverField={onHoverField} />
      ))}
    </ol>
  );
}

function StepRow({
  step,
  status,
  isLive,
  last,
  onHoverField,
}: {
  step: StepView;
  status: StepView["status"];
  isLive: boolean;
  last: boolean;
  onHoverField: (n: string[]) => void;
}) {
  const meta = STAGE_TITLES[step.stage];
  const finished = status !== "pending" && status !== "running";
  const flagged = step.rules.some((r) => r.action !== "none") || step.status === "failed";
  const hasDetail = finished && (step.stage === "extract" || step.rules.length > 0 || step.stage === "po_match" || step.outputJson != null);
  const [open, setOpen] = useState<boolean | null>(null);
  const isOpen = open ?? (finished && (step.stage === "extract" || flagged));
  const ai = step.ai;

  return (
    <li className={`${styles.step} ${last ? styles.stepLast : ""}`} data-status={status}>
      <div className={styles.stepRail}>
        <StepIcon status={status} animate={isLive} />
        {!last ? <span className={`${styles.railLine} ${finished ? styles.railDone : ""}`} /> : null}
      </div>
      <div className={styles.stepBody}>
        <button
          type="button"
          className={styles.stepHead}
          onClick={() => hasDetail && setOpen(!isOpen)}
          aria-expanded={hasDetail ? isOpen : undefined}
          disabled={!hasDetail}
        >
          <span className={styles.stepTitle}>
            {meta.title}
            {meta.ai ? (
              <Tag size="sm" type="purple" className={styles.aiTag}>
                AI
              </Tag>
            ) : null}
          </span>
          <span className={styles.stepMeta}>
            {finished && ai ? <span className={styles.model}>{ai.cached ? "saved reading" : ai.model}</span> : null}
            {finished && step.durationMs != null ? <span className="num">{seconds(step.durationMs)}</span> : null}
            {hasDetail ? (
              <motion.span animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: dur.fast02 }} className={styles.chev}>
                <ChevronDown size={16} />
              </motion.span>
            ) : null}
          </span>
        </button>
        <AnimatePresence initial={false}>
          {finished ? (
            <motion.p
              key="headline"
              className={styles.stepHeadline}
              initial={{ opacity: 0, y: -2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: dur.moderate01, ease: ease.entranceProductive }}
            >
              {step.headline}
            </motion.p>
          ) : (
            <p className={styles.stepWhat}>{status === "running" ? `${meta.what}…` : meta.what}</p>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {hasDetail && isOpen ? (
            <motion.div
              key="detail"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: dur.moderate02, ease: ease.productive }}
              className={styles.stepDetailWrap}
            >
              <div className={styles.stepDetail}>
                <StepDetail step={step} onHoverField={onHoverField} />
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </li>
  );
}

function StepDetail({ step, onHoverField }: { step: StepView; onHoverField: (n: string[]) => void }) {
  const [raw, setRaw] = useState(false);
  const ex = step.stage === "extract" ? (step.outputJson as Extraction | null) : null;
  const po = step.stage === "po_match" ? (step.outputJson as PoMatchOut | null) : null;
  return (
    <>
      {ex?.isInvoice ? <FieldList ex={ex} onHover={onHoverField} /> : null}
      {step.warnings.length ? (
        <ul className={styles.warnings}>
          {step.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      {step.rules.length ? (
        <ul className={styles.rules}>
          {step.rules.map((r, i) => (
            <motion.li
              key={i}
              className={styles.rule}
              initial={{ opacity: 0, x: -4 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: dur.moderate01, delay: i * 0.03 }}
            >
              <StatusIcon tone={ruleTone(r)} size={16} />
              <div>
                <span className={styles.ruleName}>
                  {ruleLabel(r.code, r.result)} <code className={styles.code}>{r.code}</code>
                </span>
                <p className={styles.ruleMsg}>{r.message}</p>
              </div>
            </motion.li>
          ))}
        </ul>
      ) : null}
      {po?.billing ? <Billing b={po.billing} /> : null}
      {po?.lineChecks.length ? (
        <table className={styles.lines}>
          <thead>
            <tr>
              <th>Invoice line</th>
              <th>PO line</th>
              <th className={styles.r}>Qty / PO / received</th>
              <th className={styles.r}>Rate / PO rate</th>
            </tr>
          </thead>
          <tbody>
            {po.lineChecks.map((l, i) => (
              <tr key={i}>
                <td>{l.description}</td>
                <td>{l.poLine ?? <em>Not on the PO</em>}</td>
                <td className={`${styles.r} num`}>
                  {l.qty ?? "—"} / {l.poQty ?? "—"} / {l.received ?? "—"}
                </td>
                <td className={`${styles.r} num`}>
                  {rupees(l.netRate, { decimals: true })} / {rupees(l.poRate, { decimals: true })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {step.outputJson != null ? (
        <div className={styles.raw}>
          <button type="button" className={styles.rawToggle} onClick={() => setRaw(!raw)} aria-expanded={raw}>
            {raw ? "Hide" : "Show"} raw output
            {step.ai ? ` · ${step.ai.cached ? "saved reading" : step.ai.model}${step.ai.inputTokens ? ` · ${step.ai.inputTokens} in / ${step.ai.outputTokens ?? 0} out tokens` : ""}` : ""}
          </button>
          {raw ? (
            <CodeSnippet type="multi" feedback="Copied" maxCollapsedNumberOfRows={14} className={styles.rawCode}>
              {JSON.stringify(step.outputJson, null, 2)}
            </CodeSnippet>
          ) : null}
        </div>
      ) : null}
    </>
  );
}

function Billing({ b }: { b: NonNullable<PoMatchOut["billing"]> }) {
  const max = Math.max(b.poTotal, b.afterThis);
  const pct = (n: number) => `${(n / max) * 100}%`;
  const over = b.afterThis > b.poTotal;
  return (
    <div className={styles.billing}>
      <div className={styles.billingHead}>
        <span>Billed against the PO</span>
        <span className="num">
          {rupees(b.afterThis)} of {rupees(b.poTotal)}
          {over ? ` (${b.overPct.toFixed(1)}% over)` : ""}
        </span>
      </div>
      <div className={styles.bar}>
        <motion.span className={styles.barBefore} initial={{ width: 0 }} animate={{ width: pct(b.billedBefore) }} transition={{ duration: dur.slow01, ease: ease.expressive }} />
        <motion.span
          className={`${styles.barThis} ${over ? styles.barOver : ""}`}
          initial={{ width: 0 }}
          animate={{ width: pct(b.thisInvoice) }}
          transition={{ duration: dur.slow01, ease: ease.expressive, delay: 0.15 }}
        />
        <span className={styles.barLimit} style={{ left: pct(b.poTotal) }} />
      </div>
      <div className={styles.billingLegend}>
        <span>
          <i className={styles.barBefore} /> Earlier invoices {rupees(b.billedBefore)}
        </span>
        <span>
          <i className={`${styles.barThis} ${over ? styles.barOver : ""}`} /> This invoice {rupees(b.thisInvoice)}
        </span>
      </div>
    </div>
  );
}
