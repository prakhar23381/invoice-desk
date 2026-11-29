"use client";
/**
 * Dashboard (home): manager figures on top, the decisions chart and why
 * invoices were held, then every run, newest first (PLAN §8.5).
 */
import {
  Button,
  Dropdown,
  SkeletonPlaceholder,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableHeader,
  TableRow,
  TableToolbar,
  TableToolbarContent,
  TableToolbarSearch,
  Tag,
} from "@carbon/react";
import { Add } from "@carbon/icons-react";
import { AnimatePresence, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import type { Stats } from "@/server/stats";
import { usePoll } from "@/ui/api";
import { CountUp } from "@/ui/CountUp";
import { relativeTime, rupees, rupeesShort, seconds } from "@/ui/format";
import { dur, ease } from "@/ui/motion";
import { Page } from "@/ui/Page";
import { DecisionLabel } from "@/ui/status";
import { DecisionsChart } from "./DecisionsChart";
import styles from "./Dashboard.module.scss";

type Decision = "approve" | "hold" | "reject";
interface RunRow {
  id: string;
  source: string;
  fileName: string;
  status: "queued" | "running" | "done" | "failed";
  decision: Decision | null;
  finalDecision: Decision | null;
  vendorName: string | null;
  invoiceNumber: string | null;
  invoiceTotal: number | null;
  poNumber: string | null;
  durationMs: number | null;
  usedCachedExtraction: boolean;
  createdAt: string;
  error: string | null;
}

const FILTERS = [
  { id: "all", text: "All decisions" },
  { id: "approve", text: "Approved" },
  { id: "hold", text: "Held" },
  { id: "reject", text: "Rejected" },
  { id: "review", text: "Waiting for review" },
];

export function Dashboard() {
  const router = useRouter();
  const stats = usePoll<Stats>("/api/stats", 4000);
  const runs = usePoll<{ runs: RunRow[] }>("/api/runs?limit=200", 3000);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (runs.data?.runs ?? []).filter((r) => {
      if (filter === "review" && !(r.decision === "hold" && !r.finalDecision)) return false;
      if (filter !== "all" && filter !== "review" && (r.finalDecision ?? r.decision) !== filter) return false;
      if (!q) return true;
      return [r.fileName, r.vendorName, r.invoiceNumber, r.poNumber].some((v) => v?.toLowerCase().includes(q));
    });
  }, [runs.data, query, filter]);

  const s = stats.data;

  return (
    <Page
      title="Dashboard"
      description="Every invoice Invoice Desk has processed for Kestrel Foods, and how the automatic decisions are going. Figures count invoices run here; the chart also shows imported history."
      actions={
        <Button as={Link} href="/new" renderIcon={Add}>
          New run
        </Button>
      }
    >
      <section className={styles.kpis} aria-label="Key figures">
        <Kpi label="Invoices processed" loading={!s} value={s?.processed ?? 0} format={(n) => Math.round(n).toString()} />
        <Kpi
          label="Auto-approved"
          loading={!s}
          value={s?.autoApprovedPct != null ? s.autoApprovedPct * 100 : 0}
          format={(n) => (s?.autoApprovedPct == null ? "—" : `${Math.round(n)}%`)}
          hint={s ? `${s.autoApproved} with no human touch` : undefined}
        />
        <Kpi
          label="Waiting for review"
          loading={!s}
          value={s?.waiting.count ?? 0}
          format={(n) => Math.round(n).toString()}
          hint={s ? `${rupeesShort(s.waiting.value)} on hold` : undefined}
          href={s?.waiting.count ? "/review" : undefined}
          tone={s?.waiting.count ? "warning" : undefined}
        />
        <Kpi
          label="Rejected"
          loading={!s}
          value={s?.rejected.count ?? 0}
          format={(n) => Math.round(n).toString()}
          hint={s ? `${rupeesShort(s.rejected.value)} not paid out` : undefined}
        />
        <Kpi label="Value processed" loading={!s} value={s?.valueProcessed ?? 0} format={(n) => rupeesShort(n)} />
        <Kpi
          label="Average time per invoice"
          loading={!s}
          value={s?.avgDurationMs ?? 0}
          format={(n) => (s?.avgDurationMs == null ? "—" : seconds(n))}
          hint="upload to decision"
        />
      </section>

      <section className={styles.charts}>
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Decisions per day</h2>
          <p className={styles.cardHint}>
            Automatic decisions, last 14 days{s?.importedRuns ? " · includes imported history" : ""}
          </p>
          {s ? <DecisionsChart perDay={s.perDay} /> : <SkeletonPlaceholder className={styles.chartSkeleton} />}
        </div>
        <div className={styles.card}>
          <h2 className={styles.cardTitle}>Why invoices were held</h2>
          <p className={styles.cardHint}>Reasons across all held invoices{s?.importedRuns ? ", including imported history" : ""}</p>
          {s?.holdReasons.length ? (
            <ol className={styles.reasons}>
              {s.holdReasons.map((r, i) => (
                <li key={r.code}>
                  <div className={styles.reasonHead}>
                    <span>{r.label}</span>
                    <span className="num">{r.count}</span>
                  </div>
                  <span className={styles.reasonBar}>
                    <motion.span
                      initial={{ width: 0 }}
                      animate={{ width: `${(r.count / s.holdReasons[0].count) * 100}%` }}
                      transition={{ duration: dur.slow01, ease: ease.expressive, delay: i * 0.05 }}
                    />
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className={styles.empty}>{s ? "Nothing held yet." : ""}</p>
          )}
        </div>
      </section>

      <TableContainer title="Runs" description="Newest first. Select a run to see every step." className={styles.table}>
        <TableToolbar>
          <TableToolbarContent>
            <TableToolbarSearch persistent placeholder="Search vendor, invoice, PO or file" onChange={(e) => setQuery(typeof e === "string" ? e : (e.target as HTMLInputElement).value)} />
            <Dropdown
              id="decision-filter"
              label=""
              titleText=""
              hideLabel
              type="inline"
              items={FILTERS}
              itemToString={(i) => i?.text ?? ""}
              selectedItem={FILTERS.find((f) => f.id === filter)}
              onChange={({ selectedItem }) => setFilter(selectedItem?.id ?? "all")}
              className={styles.filter}
            />
          </TableToolbarContent>
        </TableToolbar>
        <Table size="md" useZebraStyles={false}>
          <TableHead>
            <TableRow>
              <TableHeader>When</TableHeader>
              <TableHeader>Vendor</TableHeader>
              <TableHeader>Invoice</TableHeader>
              <TableHeader className={styles.right}>Amount</TableHeader>
              <TableHeader>PO</TableHeader>
              <TableHeader>Decision</TableHeader>
              <TableHeader>Reviewer</TableHeader>
              <TableHeader className={styles.right}>Time</TableHeader>
            </TableRow>
          </TableHead>
          <TableBody>
            <AnimatePresence initial={false}>
              {rows.map((r) => (
                <motion.tr
                  key={r.id}
                  layout="position"
                  initial={{ opacity: 0, y: -8, backgroundColor: "var(--cds-highlight)" }}
                  animate={{ opacity: 1, y: 0, backgroundColor: "rgba(0,0,0,0)" }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: dur.moderate02, ease: ease.entrance, backgroundColor: { duration: dur.slow02, delay: 0.3 } }}
                  className={styles.row}
                  onClick={() => router.push(`/runs/${r.id}`)}
                  onKeyDown={(e) => e.key === "Enter" && router.push(`/runs/${r.id}`)}
                  tabIndex={0}
                  role="link"
                  aria-label={`Open run ${r.fileName}`}
                >
                  <TableCell title={new Date(r.createdAt).toLocaleString("en-IN")}>
                    {relativeTime(r.createdAt)}
                    {r.source === "history" ? (
                      <Tag size="sm" type="cool-gray" className={styles.imported} title="Handled before Invoice Desk; no step record">
                        Imported
                      </Tag>
                    ) : null}
                  </TableCell>
                  <TableCell>{r.vendorName ?? <span className={styles.muted}>{r.fileName}</span>}</TableCell>
                  <TableCell className="mono">{r.invoiceNumber ?? "—"}</TableCell>
                  <TableCell className={`${styles.right} num`}>{rupees(r.invoiceTotal)}</TableCell>
                  <TableCell className="mono">{r.poNumber ?? "—"}</TableCell>
                  <TableCell>
                    {r.status === "done" ? (
                      <DecisionLabel decision={r.decision} />
                    ) : r.status === "failed" ? (
                      <Tag type="red" size="sm">
                        Failed
                      </Tag>
                    ) : (
                      <Tag type="blue" size="sm">
                        {r.status === "queued" ? "Queued" : "Running"}
                      </Tag>
                    )}
                  </TableCell>
                  <TableCell>
                    {r.finalDecision ? (
                      <DecisionLabel decision={r.finalDecision} />
                    ) : r.decision === "hold" ? (
                      <span className={styles.waiting}>Waiting</span>
                    ) : (
                      <span className={styles.muted}>—</span>
                    )}
                  </TableCell>
                  <TableCell className={`${styles.right} num`}>{seconds(r.durationMs)}</TableCell>
                </motion.tr>
              ))}
            </AnimatePresence>
          </TableBody>
        </Table>
        {runs.data && !rows.length ? (
          <div className={styles.emptyTable}>
            {runs.data.runs.length ? (
              <p>No runs match this search or filter.</p>
            ) : (
              <>
                <p>No invoices processed yet.</p>
                <Button as={Link} href="/new" kind="tertiary" size="sm" renderIcon={Add}>
                  Run your first invoice
                </Button>
              </>
            )}
          </div>
        ) : null}
        {!runs.data ? <SkeletonPlaceholder className={styles.tableSkeleton} /> : null}
      </TableContainer>
    </Page>
  );
}

function Kpi({
  label,
  value,
  format,
  hint,
  loading,
  href,
  tone,
}: {
  label: string;
  value: number;
  format: (n: number) => string;
  hint?: string;
  loading: boolean;
  href?: string;
  tone?: "warning";
}) {
  const body = (
    <>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{loading ? <SkeletonPlaceholder className={styles.kpiSkeleton} /> : <CountUp value={value} format={format} />}</span>
      <span className={styles.kpiHint}>{hint ?? " "}</span>
    </>
  );
  const cls = `${styles.kpi} ${tone === "warning" ? styles.kpiWarning : ""}`;
  return href ? (
    <Link href={href} className={`${cls} ${styles.kpiLink}`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}
