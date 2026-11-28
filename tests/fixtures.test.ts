/**
 * Checks that the demo data really sets up what each scenario claims, so the
 * pipeline is tested against correct expectations.
 */
import { describe, expect, it } from "vitest";
import { buildInvoiceDoc } from "../fixtures/invoices/compute";
import { SCENARIOS } from "../fixtures/invoices/scenarios";
import {
  BUYER,
  GOODS_RECEIPTS,
  INVOICE_HISTORY,
  PURCHASE_ORDERS,
  VENDORS,
  poTotal,
  vendorGstin,
} from "../fixtures/seed/data";
import { DEFAULT_RULE_SETTINGS as S } from "../src/lib/settings";
import { validateGstin } from "../src/lib/gstin";
import { normaliseInvoiceNumber } from "../src/lib/invoice-number";

const scenario = (id: string) => SCENARIOS.find((s) => s.id === id)!;
const po = (n: string) => PURCHASE_ORDERS.find((p) => p.poNumber === n)!;
const billedOn = (n: string) => INVOICE_HISTORY.filter((i) => i.poNumber === n).reduce((s, i) => s + i.subtotal, 0);

describe("reference data", () => {
  it("every GSTIN is valid", () => {
    for (const v of VENDORS) expect(validateGstin(vendorGstin(v)).valid).toBe(true);
    expect(validateGstin(BUYER.gstin).valid).toBe(true);
  });

  it("every PO, receipt and history invoice points at something that exists", () => {
    const vendorKeys = new Set(VENDORS.map((v) => v.key));
    for (const p of PURCHASE_ORDERS) expect(vendorKeys.has(p.vendor)).toBe(true);
    for (const g of GOODS_RECEIPTS) expect(po(g.poNumber).lines.some((l) => l.sku === g.sku)).toBe(true);
    for (const i of INVOICE_HISTORY) {
      expect(po(i.poNumber).vendor).toBe(i.vendor);
      expect(i.subtotal + i.tax).toBe(i.total);
    }
  });

  it("every scenario's quoted PO belongs to its vendor", () => {
    for (const s of SCENARIOS) {
      const expectedPo = s.expected.matchedPo ?? s.expected.topPoCandidate;
      if (expectedPo) expect(po(expectedPo).vendor).toBe(s.vendor);
    }
  });
});

describe("scenarios set up what they claim", () => {
  it("HP-1 lines match the PO exactly and were fully received", () => {
    const doc = buildInvoiceDoc(scenario("HP-1"));
    const p = po("PO-2026-0412");
    expect(doc.subtotal).toBe(poTotal(p));
    doc.lines.forEach((l, i) => {
      expect(l.qty).toBe(p.lines[i].qty);
      expect(l.rate).toBe(p.lines[i].unitPrice);
    });
    expect(doc.total).toBe(159300);
  });

  it("HP-2 price difference is inside the tolerance", () => {
    const doc = buildInvoiceDoc(scenario("HP-2"));
    const poLine = po("PO-2026-0405").lines[0];
    const diff = doc.lines[0].amount - poLine.qty * poLine.unitPrice;
    const allowed = Math.min((S.priceVariancePct / 100) * poLine.qty * poLine.unitPrice, S.priceVarianceRupees);
    expect(diff).toBeGreaterThan(0);
    expect(diff).toBeLessThanOrEqual(allowed);
  });

  it("EC-1 is fine on its own but overbills the PO cumulatively, between tolerance and reject limit", () => {
    const doc = buildInvoiceDoc(scenario("EC-1"));
    const p = po("PO-2026-0377");
    expect(doc.subtotal).toBeLessThan(poTotal(p));
    const overPct = ((billedOn("PO-2026-0377") + doc.subtotal - poTotal(p)) / poTotal(p)) * 100;
    expect(overPct).toBeCloseTo(2.5);
    expect(overPct).toBeGreaterThan(S.overbillTolerancePct);
    expect(overPct).toBeLessThanOrEqual(S.overbillRejectPct);
  });

  it("EC-2 normalises to the same number as the approved original, same total", () => {
    const original = INVOICE_HISTORY.find((i) => i.invoiceNumber === "ACM/2026/0542")!;
    const s = scenario("EC-2");
    expect(s.invoiceNumber).not.toBe(original.invoiceNumber);
    expect(normaliseInvoiceNumber(s.invoiceNumber)).toBe(normaliseInvoiceNumber(original.invoiceNumber));
    expect(buildInvoiceDoc(s).total).toBe(original.total);
  });

  it("EC-3 has no PO, three open POs from the vendor with close totals, lines match PO-2026-0389", () => {
    const s = scenario("EC-3");
    expect(s.poRef).toBeNull();
    const open = PURCHASE_ORDERS.filter((p) => p.vendor === "deccan" && p.status === "open");
    expect(open).toHaveLength(3);
    const totals = open.map(poTotal);
    expect(Math.max(...totals) - Math.min(...totals)).toBeLessThan(0.1 * Math.min(...totals));
    const target = po("PO-2026-0389");
    s.lines.forEach((l, i) => {
      expect(l.qty).toBe(target.lines[i].qty);
      expect(l.rate).toBe(target.lines[i].unitPrice);
    });
  });

  it("EC-4 lines don't add up to the printed total; ex-tax it matches the PO", () => {
    const doc = buildInvoiceDoc(scenario("EC-4"));
    const printedSum = doc.lines.reduce((s, l) => s + l.printedAmount, 0);
    expect(printedSum - doc.total).toBe(9000);
    expect(doc.subtotal).toBe(poTotal(po("PO-2026-0430")));
  });

  it("EC-5 bank account differs from the vendor master", () => {
    const s = scenario("EC-5");
    expect(s.bank!.account).not.toBe(VENDORS.find((v) => v.key === "fortune")!.bankAccount);
  });

  it("EC-6 bills more than was received", () => {
    const s = scenario("EC-6");
    const received = GOODS_RECEIPTS.filter((g) => g.poNumber === "PO-2026-0399").reduce((t, g) => t + g.qtyReceived, 0);
    expect(s.lines[0].qty).toBeGreaterThan(received);
  });
});
