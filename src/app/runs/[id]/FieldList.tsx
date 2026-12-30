"use client";
/**
 * What the model read: each key field with its confidence and the printed
 * text it came from. Rows appear one by one (PLAN §8.5 #2); hovering a row
 * highlights the value on the PDF.
 */
import { motion } from "motion/react";
import { dur, ease } from "@/ui/motion";
import { isoDate, rupees } from "@/ui/format";
import type { Extraction } from "@/ui/run-types";
import styles from "./RunView.module.scss";

type Conf = "high" | "medium" | "low";
const CONF_TONE: Record<Conf, string> = {
  high: "var(--cds-support-success)",
  medium: "var(--cds-support-warning)",
  low: "var(--cds-support-error)",
};

const maskDigits = (s: string | null | undefined) => (s ? s.replace(/\d(?=(?:\D*\d){4})/g, "•") : s);
const inr2 = (n: number) => n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function FieldList({ ex, onHover }: { ex: Extraction; onHover: (needles: string[]) => void }) {
  const src = (ex as Partial<Extraction>).sources;
  const rows: { label: string; value: string; conf: Conf; source?: string | null; needles: string[]; mono?: boolean }[] = [
    { label: "Vendor", value: ex.vendorName ?? "—", conf: ex.confidence.vendor, source: src?.vendorName, needles: [ex.vendorName ?? ""] },
    { label: "GSTIN", value: ex.vendorGstin ?? "Not printed", conf: ex.confidence.vendor, needles: [ex.vendorGstin ?? ""], mono: true },
    { label: "Invoice number", value: ex.invoiceNumber ?? "—", conf: ex.confidence.invoiceNumber, source: src?.invoiceNumber, needles: [ex.invoiceNumber ?? ""], mono: true },
    { label: "Invoice date", value: isoDate(ex.invoiceDate), conf: ex.confidence.invoiceDate, source: src?.invoiceDate, needles: [src?.invoiceDate?.split(/:\s*/).pop() ?? ""] },
    { label: "PO reference", value: ex.poReference ?? "Not quoted", conf: ex.confidence.poReference, source: src?.poReference, needles: [ex.poReference ?? ""], mono: !!ex.poReference },
    {
      label: "Total",
      value: rupees(ex.total, { decimals: true }) + (ex.pricesIncludeTax ? " (prices incl. GST)" : ""),
      conf: ex.confidence.totals,
      source: src?.total,
      needles: ex.total != null ? [inr2(ex.total), ex.total.toFixed(2)] : [],
    },
    {
      label: "Bank account",
      value: ex.bankAccount ? `${maskDigits(ex.bankAccount)}${ex.bankIfsc ? ` · ${ex.bankIfsc}` : ""}` : "Not printed",
      conf: ex.confidence.bankDetails,
      source: maskDigits(src?.bankAccount),
      needles: [ex.bankIfsc ?? ""],
      mono: !!ex.bankAccount,
    },
  ];

  return (
    <div className={styles.fields}>
      {rows.map((r, i) => (
        <motion.div
          key={r.label}
          className={styles.field}
          data-field={r.label}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: dur.moderate02, ease: ease.entrance, delay: i * 0.04 }}
          onMouseEnter={() => onHover(r.needles.filter(Boolean))}
          onMouseLeave={() => onHover([])}
        >
          <span className={styles.fieldLabel}>{r.label}</span>
          <span className={`${styles.fieldValue} ${r.mono ? "mono" : ""}`}>{r.value}</span>
          <span className={styles.conf} title={`Confidence: ${r.conf}`}>
            <motion.span
              className={styles.confDot}
              style={{ background: CONF_TONE[r.conf] }}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ duration: dur.moderate01, ease: ease.expressive, delay: 0.12 + i * 0.04 }}
            />
            {r.conf}
          </span>
          {r.source ? <span className={styles.source}>&ldquo;{r.source}&rdquo;</span> : null}
        </motion.div>
      ))}

      {ex.lines.length ? (
        <motion.table
          className={styles.lines}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: dur.moderate02, delay: rows.length * 0.04 }}
        >
          <thead>
            <tr>
              <th>Item</th>
              <th className={styles.r}>Qty</th>
              <th className={styles.r}>Rate</th>
              <th className={styles.r}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {ex.lines.map((l, i) => (
              <tr key={i}>
                <td>
                  {l.description}
                  {l.hsn ? <span className={styles.hsn}> · HSN/SAC {l.hsn}</span> : null}
                  {l.freeQty ? <span className={styles.hsn}> · {l.freeQty} free</span> : null}
                  {l.discount || l.discountPct ? (
                    <span className={styles.hsn}> · less {l.discount ? rupees(l.discount, { decimals: true }) : `${l.discountPct}%`}
                      {l.secondDiscountPct ? ` and ${l.secondDiscountPct}%` : ""} discount
                    </span>
                  ) : null}
                </td>
                <td className={`${styles.r} num`}>
                  {l.qty ?? "—"} {l.unit ?? ""}
                </td>
                <td className={`${styles.r} num`}>{rupees(l.rate, { decimals: true })}</td>
                <td className={`${styles.r} num`}>{rupees(l.amount, { decimals: true })}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {ex.discount ? (
              <tr>
                <td colSpan={3}>Discount on the bill</td>
                <td className={`${styles.r} num`}>−{rupees(ex.discount, { decimals: true })}</td>
              </tr>
            ) : null}
            <tr>
              <td colSpan={3}>Subtotal · Tax</td>
              <td className={`${styles.r} num`}>
                {rupees(ex.subtotal, { decimals: true })} · {rupees(ex.taxTotal, { decimals: true })}
              </td>
            </tr>
          </tfoot>
        </motion.table>
      ) : null}

      {ex.readingNotes.length ? (
        <ul className={styles.notes}>
          {ex.readingNotes.map((n) => (
            <li key={n}>Reading note: {n}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
