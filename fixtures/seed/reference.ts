/**
 * The seed data as in-memory ReferenceData, so the rule stages can be tested
 * without a database. Ids are the readable keys (vendor key, PO number).
 */
import { normaliseInvoiceNumber } from "../../src/lib/invoice-number";
import type { ReferenceData } from "../../src/pipeline/types";
import { GOODS_RECEIPTS, INVOICE_HISTORY, PURCHASE_ORDERS, VENDORS, poTotal, vendorGstin } from "./data";

const date = (iso: string) => new Date(`${iso}T00:00:00+05:30`);

export function fixtureReferenceData(): ReferenceData {
  return {
    vendors: VENDORS.map((v) => ({
      id: v.key,
      name: v.name,
      aliases: v.aliases,
      taxId: vendorGstin(v),
      email: v.email,
      bankName: v.bankName,
      bankAccount: v.bankAccount,
      bankIfsc: v.bankIfsc,
      paymentTermsDays: v.paymentTermsDays,
      active: v.active,
    })),
    purchaseOrders: PURCHASE_ORDERS.map((po) => ({
      id: po.poNumber,
      poNumber: po.poNumber,
      vendorId: po.vendor,
      currency: "INR",
      total: poTotal(po),
      status: po.status,
      issuedAt: date(po.issuedAt),
      lines: po.lines.map((l, i) => ({
        id: `${po.poNumber}#${i + 1}`,
        lineNo: i + 1,
        sku: l.sku,
        hsn: l.hsn,
        description: l.description,
        qty: l.qty,
        unit: l.unit,
        unitPrice: l.unitPrice,
        taxRate: l.taxRate,
        qtyReceived: GOODS_RECEIPTS.filter((g) => g.poNumber === po.poNumber && g.sku === l.sku).reduce(
          (s, g) => s + g.qtyReceived,
          0,
        ),
      })),
    })),
    priorInvoices: INVOICE_HISTORY.map((inv) => ({
      id: inv.invoiceNumber,
      vendorId: inv.vendor,
      poId: inv.poNumber,
      invoiceNumber: inv.invoiceNumber,
      invoiceNumberNorm: normaliseInvoiceNumber(inv.invoiceNumber),
      invoiceDate: date(inv.invoiceDate),
      subtotal: inv.subtotal,
      total: inv.total,
      fileHash: null,
      status: inv.status,
    })),
  };
}
