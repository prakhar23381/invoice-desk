"use client";
/**
 * What the checks compare invoices against: the vendor master, purchase
 * orders (with how much has been billed against each) and goods receipts.
 * Read-only.
 */
import { SkeletonPlaceholder, Tab, TabList, TabPanel, TabPanels, Tabs, Tag } from "@carbon/react";
import { ChevronDown } from "@carbon/icons-react";
import { AnimatePresence, motion } from "motion/react";
import { Fragment, useState } from "react";
import type { ReferenceView } from "@/server/reference-view";
import { usePoll } from "@/ui/api";
import { dateShort, rupees } from "@/ui/format";
import { dur, ease } from "@/ui/motion";
import { Page } from "@/ui/Page";
import styles from "./Reference.module.scss";
import { InfoTip } from "@/ui/InfoTip";

export function Reference() {
  const { data } = usePoll<ReferenceView>("/api/reference", 30_000);
  return (
    <Page
      title="Reference data"
      description="What every invoice is checked against."
      info="The vendor master, purchase orders and goods receipts for Kestrel Foods. All invented for this demo."
    >
      {!data ? (
        <SkeletonPlaceholder className={styles.skeleton} />
      ) : (
        <Tabs>
          <TabList aria-label="Reference data" contained>
            <Tab>Vendors ({data.vendors.length})</Tab>
            <Tab>Purchase orders ({data.purchaseOrders.length})</Tab>
            <Tab>Goods receipts ({data.receipts.length})</Tab>
          </TabList>
          <TabPanels>
            <TabPanel className={styles.panel}>
              <Vendors rows={data.vendors} />
            </TabPanel>
            <TabPanel className={styles.panel}>
              <PurchaseOrders rows={data.purchaseOrders} />
            </TabPanel>
            <TabPanel className={styles.panel}>
              <Receipts rows={data.receipts} />
            </TabPanel>
          </TabPanels>
        </Tabs>
      )}
    </Page>
  );
}

function Vendors({ rows }: { rows: ReferenceView["vendors"] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Vendor</th>
          <th>GSTIN</th>
          <th>Bank on file</th>
          <th className={styles.r}>Terms</th>
          <th className={styles.r}>Open POs</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((v) => (
          <tr key={v.id}>
            <td>
              {v.name}
              <div className={styles.sub}>{v.email}</div>
            </td>
            <td className="mono">{v.gstin}</td>
            <td className={styles.bank}>{v.bank}</td>
            <td className={`${styles.r} num`}>{v.paymentTermsDays} days</td>
            <td className={`${styles.r} num`}>{v.openPos}</td>
            <td>{v.active ? <Tag type="green" size="sm">Active</Tag> : <Tag type="gray" size="sm">Inactive</Tag>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function PurchaseOrders({ rows }: { rows: ReferenceView["purchaseOrders"] }) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th />
          <th>PO</th>
          <th>Vendor</th>
          <th>Issued</th>
          <th className={styles.r}>Value (ex-GST)</th>
          <th className={styles.billedCol}>
            Billed so far
            <InfoTip>Approved, held and reviewer-approved invoices on this PO, so it moves as you run invoices.</InfoTip>
          </th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((p) => {
          const pct = p.total ? p.billed / p.total : 0;
          const isOpen = open === p.id;
          return (
            <Fragment key={p.id}>
              <tr className={styles.clickable} onClick={() => setOpen(isOpen ? null : p.id)} aria-expanded={isOpen}>
                <td className={styles.chevCell}>
                  <motion.span animate={{ rotate: isOpen ? 180 : 0 }} transition={{ duration: dur.fast02 }} style={{ display: "inline-flex" }}>
                    <ChevronDown size={16} />
                  </motion.span>
                </td>
                <td className="mono">{p.poNumber}</td>
                <td>{p.vendor}</td>
                <td>{dateShort(p.issuedAt)}</td>
                <td className={`${styles.r} num`}>{rupees(p.total)}</td>
                <td>
                  <div className={styles.billed}>
                    <span className={styles.billedBar}>
                      <motion.span
                        initial={{ width: 0 }}
                        animate={{ width: `${Math.min(100, pct * 100)}%` }}
                        transition={{ duration: dur.slow01, ease: ease.expressive }}
                        style={{ background: pct > 1 ? "var(--cds-support-error)" : pct > 0.9 ? "#d2a106" : "var(--cds-interactive)" }}
                      />
                    </span>
                    <span className="num">
                      {rupees(p.billed)} · {Math.round(pct * 100)}%
                    </span>
                  </div>
                </td>
                <td>{p.status === "open" ? <Tag type="blue" size="sm">Open</Tag> : <Tag type="gray" size="sm">Closed</Tag>}</td>
              </tr>
              <AnimatePresence initial={false}>
                {isOpen ? (
                  <tr className={styles.detailRow}>
                    <td colSpan={7}>
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: "auto", opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: dur.moderate02, ease: ease.productive }}
                        style={{ overflow: "hidden" }}
                      >
                        <table className={styles.inner}>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Item</th>
                              <th>HSN/SAC</th>
                              <th className={styles.r}>Ordered</th>
                              <th className={styles.r}>Received</th>
                              <th className={styles.r}>Unit price</th>
                            </tr>
                          </thead>
                          <tbody>
                            {p.lines.map((l) => (
                              <tr key={l.lineNo}>
                                <td className="num">{l.lineNo}</td>
                                <td>{l.description}</td>
                                <td className="mono">{l.hsn ?? "—"}</td>
                                <td className={`${styles.r} num`}>
                                  {l.qty} {l.unit}
                                </td>
                                <td className={`${styles.r} num`}>{l.hsn?.startsWith("99") ? "service" : `${l.received} ${l.unit}`}</td>
                                <td className={`${styles.r} num`}>{rupees(l.unitPrice, { decimals: true })}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </motion.div>
                    </td>
                  </tr>
                ) : null}
              </AnimatePresence>
            </Fragment>
          );
        })}
      </tbody>
    </table>
  );
}

function Receipts({ rows }: { rows: ReferenceView["receipts"] }) {
  return (
    <table className={styles.table}>
      <thead>
        <tr>
          <th>Received</th>
          <th>PO</th>
          <th>Vendor</th>
          <th>Item</th>
          <th className={styles.r}>Quantity</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.id}>
            <td>{dateShort(r.receivedAt)}</td>
            <td className="mono">{r.poNumber}</td>
            <td>{r.vendor}</td>
            <td>{r.item}</td>
            <td className={`${styles.r} num`}>
              {r.qty} {r.unit}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
