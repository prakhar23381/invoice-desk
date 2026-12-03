"use client";
/**
 * Live run view and run detail (same layout): the invoice PDF on the left;
 * on the right the decision building up, the nine stages, then the outcome
 * and, for holds, the review panel (PLAN §8.5).
 */
import { Button, InlineNotification, SkeletonText, Tag } from "@carbon/react";
import { Renew, Launch, ChevronRight } from "@carbon/icons-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, ViewTransition } from "react";
import { api, usePoll } from "@/ui/api";
import { isoDate, rupees, seconds } from "@/ui/format";
import { Page } from "@/ui/Page";
import { ReviewPanel } from "@/ui/ReviewPanel";
import type { Decision, Extraction, RunView as Run } from "@/ui/run-types";
import { DecisionLabel } from "@/ui/status";
import { ruleLabel } from "@/lib/rule-labels";
import { useToast } from "@/ui/Toasts";
import { DecisionPanel } from "./DecisionPanel";
import { Outcome } from "./Outcome";
import { Timeline } from "./Timeline";
import { useStagedReveal } from "./useStagedReveal";
import styles from "./RunView.module.scss";

const PdfPanel = dynamic(() => import("./PdfPanel"), { ssr: false });

const ACTIVE = new Set(["queued", "running"]);
const noSubscribe = () => () => {};

export function RunView() {
  const { id } = useParams<{ id: string }>();
  // File name handed over by the New run screen, so the header can render
  // (and morph from the clicked card) before the run is fetched.
  const fileHint = useSyncExternalStore(
    noSubscribe,
    () => sessionStorage.getItem(`run-file:${id}`),
    () => null,
  );
  const toast = useToast();
  const [override, setOverride] = useState<Run | null>(null);
  const { data, error, refresh } = usePoll<Run>(`/api/runs/${id}`, 700, (r) => ACTIVE.has(r.status));
  const run = override && data && override.reviews.length >= data.reviews.length ? override : data;

  // Live if the run was still going when the page opened (or was retried here).
  const [live, setLive] = useState<boolean | null>(null);
  if (data && live === null) setLive(ACTIVE.has(data.status));
  const { revealed, displayStatus, isLive, allRevealed } = useStagedReveal(run?.steps, live);

  // Elapsed time while running.
  const [now, setNow] = useState(() => Date.now());
  const running = !!run && (ACTIVE.has(run.status) || !allRevealed);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(t);
  }, [running]);

  const [highlight, setHighlight] = useState<string[]>([]);

  if (error && !run)
    return (
      <Page title="Run not found" eyebrow={<Link href="/">Dashboard</Link>}>
        <InlineNotification
          kind="info"
          title={error === "Run not found." ? "This run doesn't exist" : "Couldn't load this run"}
          subtitle={error === "Run not found." ? "It may have been cleared when the demo data was reset." : error}
          lowContrast
          hideCloseButton
          className={styles.notice}
        />
        <Button as={Link} href="/" kind="tertiary" size="md" style={{ marginTop: "1rem" }}>
          Back to the dashboard
        </Button>
      </Page>
    );

  if (run?.source === "history") return <ImportedRun run={run} />;

  const steps = run?.steps ?? [];
  const decideIdx = steps.findIndex((s) => s.stage === "decide");
  const explainIdx = steps.findIndex((s) => s.stage === "explain");
  const settled = !!run && decideIdx >= 0 && revealed > decideIdx;
  const explained = !!run && explainIdx >= 0 && revealed > explainIdx;
  const visibleRules = steps.slice(0, revealed).flatMap((s) => s.rules);
  const failed = run?.status === "failed" && allRevealed;
  const elapsed = run?.startedAt ? (running ? now - new Date(run.startedAt).getTime() : (run.durationMs ?? 0)) : null;
  const explainStep = steps[explainIdx];

  // While the run is still going, show what earlier stages already know
  // (the run row itself is only filled in when the whole run is saved).
  const extractIdx = steps.findIndex((s) => s.stage === "extract");
  const ex = extractIdx >= 0 && revealed > extractIdx ? (steps[extractIdx].outputJson as Extraction | null) : null;
  const decidedLive = settled ? ((steps[decideIdx].outputJson as { decision?: Decision } | null)?.decision ?? null) : null;
  const decision = run?.decision ?? decidedLive;
  const view = run
    ? {
        vendorName: run.vendorName ?? ex?.vendorName ?? null,
        invoiceNumber: run.invoiceNumber ?? ex?.invoiceNumber ?? null,
        invoiceDate: run.invoiceDate ?? ex?.invoiceDate ?? null,
        invoiceTotal: run.invoiceTotal ?? ex?.total ?? null,
      }
    : null;

  async function retry() {
    try {
      await api(`/api/runs/${id}/retry`, { method: "POST" });
      setLive(true);
      toast({ kind: "info", title: "Retrying the run" });
      void refresh();
    } catch (e) {
      toast({ kind: "error", title: "Couldn't retry", subtitle: e instanceof Error ? e.message : String(e) });
    }
  }

  return (
    <Page
      eyebrow={
        <>
          <Link href="/">Dashboard</Link>
          <ChevronRight size={12} />
          <span>{run?.source === "sample" ? `Sample invoice` : "Uploaded invoice"}</span>
        </>
      }
      title={
        <ViewTransition name="run-file" share="morph">
          <span className={`${styles.fileTitle} mono`}>{run?.fileName ?? fileHint ?? "…"}</span>
        </ViewTransition>
      }
      actions={
        <>
          {failed ? (
            <Button kind="primary" size="md" renderIcon={Renew} onClick={retry}>
              Retry run
            </Button>
          ) : null}
          {run?.hasFile ? (
            <Button kind="ghost" size="md" renderIcon={Launch} href={`/api/runs/${id}/file`} target="_blank" rel="noreferrer">
              Open PDF
            </Button>
          ) : null}
        </>
      }
    >
      <div className={styles.metaRow}>
        <StatusTag run={run} running={running} decision={settled ? decision : null} />
        {run && view ? (
          <>
            <Meta label="Vendor" value={view.vendorName} />
            <Meta label="Invoice" value={view.invoiceNumber} mono />
            <Meta label="Date" value={view.invoiceDate ? isoDate(view.invoiceDate) : null} />
            <Meta label="Total" value={view.invoiceTotal != null ? rupees(view.invoiceTotal, { decimals: true }) : null} num />
            <Meta label="PO" value={run.poNumber ? `${run.poNumber}${run.poMatchMethod === "inferred" ? " (suggested)" : run.poMatchMethod === "manual" ? " (linked by reviewer)" : ""}` : null} mono />
            <Meta label="AI reading" value={run.status === "done" ? (run.usedCachedExtraction ? "Saved reading (cache)" : (run.model ?? "—")) : null} />
            <Meta label="Time" value={elapsed != null ? seconds(elapsed) : null} num />
          </>
        ) : (
          <SkeletonText width="60%" />
        )}
      </div>

      <div className={styles.layout}>
        <aside className={styles.pdf} aria-label="Invoice PDF">
          {run?.hasFile ? <PdfPanel url={`/api/runs/${id}/file`} highlight={highlight} /> : <div className={styles.pdfPlaceholder} />}
        </aside>

        <div className={styles.right}>
          <DecisionPanel
            rules={visibleRules}
            decision={decision}
            finalDecision={run?.finalDecision ?? null}
            settled={settled}
            failed={!!failed}
            running={running}
          />

          {failed && run?.error ? (
            <InlineNotification kind="error" title="The run stopped" subtitle={`${run.error} You can retry it.`} lowContrast hideCloseButton className={styles.notice} />
          ) : null}

          {run ? (
            <Timeline steps={steps} displayStatus={displayStatus} isLive={isLive} onHoverField={setHighlight} />
          ) : (
            <div className={styles.timelineSkeleton}>
              <SkeletonText paragraph lineCount={9} />
            </div>
          )}

          {run && explained && allRevealed ? (
            <>
              {run.decision === "hold" && !run.finalDecision ? (
                <section className={styles.card}>
                  <h3 className={styles.cardTitle}>Review</h3>
                  <ReviewPanel run={run} onDone={(u) => setOverride(u)} />
                </section>
              ) : null}
              <Outcome run={run} aiExplained={!!explainStep?.ai && !explainStep.ai.cached} />
            </>
          ) : null}
        </div>
      </div>
    </Page>
  );
}

function StatusTag({ run, running, decision }: { run: Run | null; running: boolean; decision: Decision | null }) {
  if (!run) return null;
  if (run.status === "failed" && !running) return <Tag type="red">Failed</Tag>;
  if (!decision)
    return (
      <Tag type="blue" className={styles.liveTag}>
        <span className={styles.liveDot} /> {run.status === "queued" ? "Queued" : "Running"}
      </Tag>
    );
  return (
    <span className={styles.statusDecision}>
      <DecisionLabel decision={run.finalDecision ?? decision} />
    </span>
  );
}

function Meta({ label, value, mono, num }: { label: string; value: string | null | undefined; mono?: boolean; num?: boolean }) {
  return (
    <div className={styles.meta}>
      <span className={styles.metaLabel}>{label}</span>
      <span className={`${styles.metaValue} ${mono ? "mono" : ""} ${num ? "num" : ""}`}>{value ?? "—"}</span>
    </div>
  );
}

/** Imported history (handled before Invoice Desk): no PDF and no step record, so just the outcome. */
function ImportedRun({ run }: { run: Run }) {
  const d = run.decision;
  return (
    <Page
      eyebrow={
        <>
          <Link href="/">Dashboard</Link>
          <ChevronRight size={12} />
          <span>Imported record</span>
        </>
      }
      title={<span className={`${styles.fileTitle} mono`}>{run.fileName}</span>}
    >
      <div className={styles.metaRow}>
        <span className={styles.statusDecision}>
          <DecisionLabel decision={run.finalDecision ?? d} />
        </span>
        <Meta label="Vendor" value={run.vendorName} />
        <Meta label="Invoice" value={run.invoiceNumber} mono />
        <Meta label="Total" value={run.invoiceTotal != null ? rupees(run.invoiceTotal, { decimals: true }) : null} num />
        <Meta label="PO" value={run.poNumber} mono />
      </div>
      <InlineNotification
        kind="info"
        lowContrast
        hideCloseButton
        className={styles.notice}
        title="Imported record"
        subtitle="This invoice was handled before Invoice Desk and imported for the dashboard history. There is no PDF or step-by-step record; run an invoice to see the full trail."
      />
      <section className={styles.card} style={{ marginTop: "1rem", maxWidth: "48rem" }}>
        <h3 className={styles.cardTitle}>Outcome</h3>
        <p className={styles.summary}>
          Automatic decision: <strong>{d ? DECISION_PAST[d] : "—"}</strong>
          {run.decisionReasons.length ? ` (${run.decisionReasons.map((c) => ruleLabel(c)).join(", ")})` : ""}
          {run.finalDecision ? (
            <>
              . Reviewer decision: <strong>{DECISION_PAST[run.finalDecision]}</strong>.
            </>
          ) : (
            "."
          )}
        </p>
      </section>
    </Page>
  );
}

const DECISION_PAST = { approve: "approved", hold: "held", reject: "rejected" } as const;
