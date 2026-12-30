/** Discounts on a line and on the whole bill: arithmetic and price checks. */
import { describe, expect, it } from "vitest";
import { fixtureReferenceData } from "../fixtures/seed/reference";
import { DEFAULT_RULE_SETTINGS } from "../src/lib/settings";
import { effectiveRate, lineNet } from "../src/pipeline/discount";
import type { Extraction, ExtractedLine } from "../src/pipeline/extraction";
import { poMatch } from "../src/pipeline/stages/po-match";
import { selfCheck } from "../src/pipeline/stages/self-check";
import { toExtraction } from "./helpers";

const line = (o: Partial<ExtractedLine>): ExtractedLine => ({
  description: "Item", hsn: null, qty: 10, unit: "pcs", rate: 100, unitsPerPack: null, freeQty: null, rateIncludesTax: false, discountPct: null, discount: null, secondDiscountPct: null, amount: 1000, taxRate: 5, ...o,
});
const bill = (o: Partial<Extraction>): Extraction => ({
  ...toExtraction({
    vendorName: "V", vendorGstin: "", invoiceNumber: "1", invoiceDate: "2026-11-01", dueDate: null, poReference: null, currency: "INR",
    pricesIncludeTax: false, lines: [], subtotal: 0, taxTotal: 0, total: 0, bankAccount: null, bankIfsc: null,
  }),
  ...o,
});
const run = (o: Partial<Extraction>) => selfCheck(bill(o), DEFAULT_RULE_SETTINGS, new Date("2026-11-29")).output;

describe("line discounts", () => {
  it.each([
    ["percent", line({ discountPct: 10, amount: 900 })],
    ["rupees", line({ discount: 100, amount: 900 })],
    ["rupees win over percent", line({ discountPct: 5, discount: 100, amount: 900 })],
  ])("accepts a line net of its discount: %s", (_n, l) => {
    const out = run({ lines: [l], subtotal: 900, taxTotal: 45, total: 945 });
    expect(out.mathProblems).toEqual([]);
    expect(out.netSubtotal).toBe(900);
    expect(lineNet(l)).toBe(900);
    expect(effectiveRate(l)).toBeCloseTo(90);
  });

  it("still catches a wrong line amount", () => {
    expect(run({ lines: [line({ discountPct: 10, amount: 950 })], subtotal: 950, taxTotal: 47.5, total: 997.5 }).mathProblems[0]).toContain("less the discount");
  });

  it("accepts a lower amount only when a discount is printed", () => {
    expect(run({ lines: [line({ amount: 900 })], subtotal: 900, taxTotal: 45, total: 945 }).mathProblems).toHaveLength(1);
  });

  it("accepts gross line amounts when the discount comes off below, counted once", () => {
    for (const discount of [null, 100]) {
      const out = run({ lines: [line({ discountPct: 10 })], subtotal: 1000, discount, taxTotal: 45, total: 945 });
      expect(out.mathProblems).toEqual([]);
      expect(out.netSubtotal).toBe(900);
    }
  });
});

describe("discount on the whole bill", () => {
  const lines = [line({ qty: 1, rate: 1160, amount: 1160 })];
  it.each([["before", 1160], ["after", 1040]])("accepts a subtotal printed %s the discount", (_n, subtotal) => {
    const out = run({ lines, subtotal, discount: 120, taxTotal: 52, total: 1092 });
    expect(out.mathProblems).toEqual([]);
    expect(out.netSubtotal).toBe(1040);
  });

  it("holds when a printed discount was never taken off", () => {
    expect(run({ lines, subtotal: 1160, discount: 120, taxTotal: 58, total: 1218 }).mathProblems).toHaveLength(1);
  });

  it("works when prices include tax", () => {
    const base = { lines, pricesIncludeTax: true, subtotal: null, discount: 120, taxTotal: null };
    expect(run({ ...base, total: 1040 }).mathProblems).toEqual([]);
    expect(run({ ...base, total: 1160 }).mathProblems).toHaveLength(1);
  });

  it("reads extractions saved before discounts existed", () => {
    const old = JSON.parse(JSON.stringify(bill({ lines, subtotal: 1160, taxTotal: 58, total: 1218 })));
    delete old.discount;
    delete old.lines[0].discount;
    delete old.lines[0].discountPct;
    expect(selfCheck(old, DEFAULT_RULE_SETTINGS, new Date("2026-11-29")).output).toMatchObject({ mathProblems: [], netSubtotal: 1160 });
  });
});

describe("price against the PO", () => {
  const ref = fixtureReferenceData();
  const po = ref.purchaseOrders.find((p) => p.poNumber === "PO-2026-0412")!;
  const reasons = (discountPct: number | null) => {
    const l = po.lines[0];
    const rate = l.unitPrice * 1.25; // list price; 20% off gives the agreed price
    const ex = bill({ poReference: po.poNumber, lines: [line({ description: l.description, qty: 1, unit: l.unit, rate, discountPct, amount: null })], total: 1 });
    const res = poMatch({ ex, vendor: ref.vendors.find((v) => v.id === po.vendorId)!, invoiceNumberNorm: "1", netSubtotal: 1, ref, settings: DEFAULT_RULE_SETTINGS });
    return res.rules!.filter((r) => r.action !== "none").map((r) => r.code);
  };
  it("compares the price after discount", () => expect(reasons(20)).not.toContain("PRICE_VARIANCE"));
  it("flags the list price when no discount was given", () => expect(reasons(null)).toContain("PRICE_VARIANCE"));
});
