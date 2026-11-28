/**
 * Resets the database to the demo starting state: vendors, POs, goods
 * receipts, earlier invoices and default rule settings. All runs and their
 * history are deleted.
 *
 * The extraction cache is kept on purpose (it is the demo safety net).
 */
import { sql } from "drizzle-orm";
import {
  GOODS_RECEIPTS,
  INVOICE_HISTORY,
  PURCHASE_ORDERS,
  VENDORS,
  vendorGstin,
} from "../../fixtures/seed/data";
import { normaliseInvoiceNumber } from "../lib/invoice-number";
import { DEFAULT_RULE_SETTINGS } from "../lib/settings";
import { db, schema } from "./index";

const money = (n: number) => n.toFixed(2);
const date = (iso: string) => new Date(`${iso}T00:00:00+05:30`);

export interface SeedSummary {
  vendors: number;
  purchaseOrders: number;
  poLines: number;
  goodsReceipts: number;
  invoices: number;
}

export async function seedDemoData(): Promise<SeedSummary> {
  const d = db();

  await d.execute(sql`
    TRUNCATE review_actions, rule_results, run_steps, invoices, runs,
             goods_receipts, po_lines, purchase_orders, vendors, settings
    RESTART IDENTITY CASCADE
  `);

  // Vendors
  const vendorRows = await d
    .insert(schema.vendors)
    .values(
      VENDORS.map((v) => ({
        name: v.name,
        aliases: v.aliases,
        taxId: vendorGstin(v),
        address: v.address.join(", "),
        email: v.email,
        phone: v.phone,
        bankName: v.bankName,
        bankAccount: v.bankAccount,
        bankIfsc: v.bankIfsc,
        paymentTermsDays: v.paymentTermsDays,
        active: v.active,
      })),
    )
    .returning({ id: schema.vendors.id, taxId: schema.vendors.taxId });
  const vendorId = new Map(VENDORS.map((v) => [v.key, vendorRows.find((r) => r.taxId === vendorGstin(v))!.id]));

  // Purchase orders
  const poRows = await d
    .insert(schema.purchaseOrders)
    .values(
      PURCHASE_ORDERS.map((po) => ({
        poNumber: po.poNumber,
        vendorId: vendorId.get(po.vendor)!,
        currency: "INR",
        total: money(po.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0)),
        status: po.status,
        issuedAt: date(po.issuedAt),
      })),
    )
    .returning({ id: schema.purchaseOrders.id, poNumber: schema.purchaseOrders.poNumber });
  const poId = new Map(poRows.map((r) => [r.poNumber, r.id]));

  // PO lines
  const lineRows = await d
    .insert(schema.poLines)
    .values(
      PURCHASE_ORDERS.flatMap((po) =>
        po.lines.map((l, i) => ({
          poId: poId.get(po.poNumber)!,
          lineNo: i + 1,
          sku: l.sku,
          hsn: l.hsn,
          description: l.description,
          qty: String(l.qty),
          unit: l.unit,
          unitPrice: money(l.unitPrice),
          taxRate: String(l.taxRate),
        })),
      ),
    )
    .returning({ id: schema.poLines.id, poId: schema.poLines.poId, sku: schema.poLines.sku });
  const lineId = (poNumber: string, sku: string) => {
    const row = lineRows.find((r) => r.poId === poId.get(poNumber) && r.sku === sku);
    if (!row) throw new Error(`No PO line ${poNumber} / ${sku}`);
    return row.id;
  };

  // Goods receipts
  await d.insert(schema.goodsReceipts).values(
    GOODS_RECEIPTS.map((g) => ({
      poId: poId.get(g.poNumber)!,
      poLineId: lineId(g.poNumber, g.sku),
      qtyReceived: String(g.qtyReceived),
      receivedAt: date(g.receivedAt),
    })),
  );

  // Earlier invoices
  await d.insert(schema.invoices).values(
    INVOICE_HISTORY.map((inv) => ({
      vendorId: vendorId.get(inv.vendor)!,
      poId: poId.get(inv.poNumber)!,
      poReference: inv.poNumber,
      invoiceNumber: inv.invoiceNumber,
      invoiceNumberNorm: normaliseInvoiceNumber(inv.invoiceNumber),
      invoiceDate: date(inv.invoiceDate),
      currency: "INR",
      subtotal: money(inv.subtotal),
      tax: money(inv.tax),
      total: money(inv.total),
      status: inv.status,
    })),
  );

  // Settings
  await d.insert(schema.settings).values({ key: "rules", value: DEFAULT_RULE_SETTINGS });

  return {
    vendors: VENDORS.length,
    purchaseOrders: PURCHASE_ORDERS.length,
    poLines: lineRows.length,
    goodsReceipts: GOODS_RECEIPTS.length,
    invoices: INVOICE_HISTORY.length,
  };
}
