/** Reference data for the read-only Reference screen: vendors, POs with billing, receipts. */
import { db, schema } from "../db";
import { loadReferenceData } from "../pipeline/reference";

const COUNTS_AS_BILLED = ["approved", "held", "overridden"];

export async function getReferenceView() {
  const [ref, receipts] = await Promise.all([loadReferenceData(), db().select().from(schema.goodsReceipts)]);
  const vendorName = new Map(ref.vendors.map((v) => [v.id, v.name]));
  const poById = new Map(ref.purchaseOrders.map((p) => [p.id, p]));
  const lineById = new Map(ref.purchaseOrders.flatMap((p) => p.lines.map((l) => [l.id, { po: p, line: l }] as const)));

  return {
    vendors: ref.vendors.map((v) => ({
      id: v.id,
      name: v.name,
      gstin: v.taxId,
      email: v.email,
      bank: [v.bankName, v.bankAccount ? `•••• ${v.bankAccount.slice(-4)}` : null, v.bankIfsc].filter(Boolean).join(" · "),
      paymentTermsDays: v.paymentTermsDays,
      active: v.active,
      openPos: ref.purchaseOrders.filter((p) => p.vendorId === v.id && p.status === "open").length,
    })),
    purchaseOrders: ref.purchaseOrders
      .map((p) => {
        const billed = ref.priorInvoices
          .filter((i) => i.poId === p.id && i.status && COUNTS_AS_BILLED.includes(i.status))
          .reduce((s, i) => s + (i.subtotal ?? 0), 0);
        return {
          id: p.id,
          poNumber: p.poNumber,
          vendor: vendorName.get(p.vendorId) ?? "—",
          issuedAt: p.issuedAt,
          status: p.status,
          total: p.total,
          billed,
          lines: p.lines.map((l) => ({
            lineNo: l.lineNo,
            description: l.description,
            hsn: l.hsn,
            qty: l.qty,
            unit: l.unit,
            unitPrice: l.unitPrice,
            received: l.qtyReceived,
          })),
        };
      })
      .sort((a, b) => a.poNumber.localeCompare(b.poNumber)),
    receipts: receipts
      .map((r) => {
        const pl = lineById.get(r.poLineId);
        return {
          id: r.id,
          poNumber: poById.get(r.poId)?.poNumber ?? "—",
          vendor: pl ? (vendorName.get(pl.po.vendorId) ?? "—") : "—",
          item: pl?.line.description ?? "—",
          qty: Number(r.qtyReceived),
          unit: pl?.line.unit ?? "",
          receivedAt: r.receivedAt,
        };
      })
      .sort((a, b) => +new Date(b.receivedAt) - +new Date(a.receivedAt)),
  };
}
export type ReferenceView = Awaited<ReturnType<typeof getReferenceView>>;
