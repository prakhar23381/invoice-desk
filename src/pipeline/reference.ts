/**
 * Loads the reference data and settings the pipeline checks against, from
 * the database.
 */
import { eq } from "drizzle-orm";
import { db, schema } from "../db";
import { DEFAULT_RULE_SETTINGS, RuleSettings } from "../lib/settings";
import type { Extraction } from "./extraction";
import type { ExtractionCache, PoRec, ReferenceData } from "./types";

const num = (v: string | null) => (v === null ? null : Number(v));

export async function loadReferenceData(): Promise<ReferenceData> {
  const d = db();
  const [vendors, pos, lines, receipts, invoices] = await Promise.all([
    d.select().from(schema.vendors),
    d.select().from(schema.purchaseOrders),
    d.select().from(schema.poLines),
    d.select().from(schema.goodsReceipts),
    d.select().from(schema.invoices),
  ]);

  const received = new Map<string, number>();
  for (const r of receipts) received.set(r.poLineId, (received.get(r.poLineId) ?? 0) + Number(r.qtyReceived));

  const purchaseOrders: PoRec[] = pos.map((po) => ({
    id: po.id,
    poNumber: po.poNumber,
    vendorId: po.vendorId,
    currency: po.currency,
    total: Number(po.total),
    status: po.status,
    issuedAt: po.issuedAt,
    lines: lines
      .filter((l) => l.poId === po.id)
      .sort((a, b) => a.lineNo - b.lineNo)
      .map((l) => ({
        id: l.id,
        lineNo: l.lineNo,
        sku: l.sku,
        hsn: l.hsn,
        description: l.description,
        qty: Number(l.qty),
        unit: l.unit,
        unitPrice: Number(l.unitPrice),
        taxRate: Number(l.taxRate),
        qtyReceived: received.get(l.id) ?? 0,
      })),
  }));

  return {
    vendors: vendors.map((v) => ({
      id: v.id,
      name: v.name,
      aliases: v.aliases,
      taxId: v.taxId,
      email: v.email,
      bankName: v.bankName,
      bankAccount: v.bankAccount,
      bankIfsc: v.bankIfsc,
      paymentTermsDays: v.paymentTermsDays,
      active: v.active,
    })),
    purchaseOrders,
    priorInvoices: invoices.map((i) => ({
      id: i.id,
      vendorId: i.vendorId,
      poId: i.poId,
      invoiceNumber: i.invoiceNumber,
      invoiceNumberNorm: i.invoiceNumberNorm,
      invoiceDate: i.invoiceDate,
      subtotal: num(i.subtotal),
      total: num(i.total),
      fileHash: i.fileHash,
      status: i.status,
    })),
  };
}

export async function loadSettings(): Promise<RuleSettings> {
  const [row] = await db().select().from(schema.settings).where(eq(schema.settings.key, "rules"));
  if (!row) return DEFAULT_RULE_SETTINGS;
  return RuleSettings.parse({ ...DEFAULT_RULE_SETTINGS, ...(row.value as object) });
}

/** Extraction cache in the `extraction_cache` table. */
export const dbExtractionCache: ExtractionCache = {
  async get(fileHash) {
    const [row] = await db()
      .select()
      .from(schema.extractionCache)
      .where(eq(schema.extractionCache.fileHash, fileHash));
    return row ? (row.extractedJson as Extraction) : null;
  },
  async set(fileHash, extraction) {
    await db()
      .insert(schema.extractionCache)
      .values({ fileHash, extractedJson: extraction })
      .onConflictDoUpdate({
        target: schema.extractionCache.fileHash,
        set: { extractedJson: extraction, createdAt: new Date() },
      });
  },
};
