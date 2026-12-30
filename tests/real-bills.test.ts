/** Column layouts seen on real Indian distributor bills. The numbers are from real bills; names are left out. */
import { describe, expect, it } from "vitest";
import { DEFAULT_RULE_SETTINGS } from "../src/lib/settings";
import { effectiveRate, lineNet } from "../src/pipeline/discount";
import type { Extraction, ExtractedLine } from "../src/pipeline/extraction";
import { decide } from "../src/pipeline/stages/decide";
import { halves, pickGstin } from "../src/pipeline/stages/second-look";
import { selfCheck } from "../src/pipeline/stages/self-check";
import { prepareUpload } from "../src/server/upload";
import { toExtraction } from "./helpers";
import { getDocumentProxy } from "unpdf";
import sharp from "sharp";

const line = (o: Partial<ExtractedLine>): ExtractedLine => ({
  description: "Item", hsn: null, qty: null, unit: "pcs", freeQty: null, rate: null, rateIncludesTax: false, discountPct: null, discount: null,
  secondDiscountPct: null, amount: null, taxRate: 5, ...o,
});
const bill = (lines: ExtractedLine[], o: Partial<Extraction> = {}): Extraction => {
  const subtotal = lines.reduce((s, l) => s + (l.amount ?? 0), 0);
  return {
    ...toExtraction({
      vendorName: "V", vendorGstin: "", invoiceNumber: "T252603886", invoiceDate: "2026-11-01", dueDate: null, poReference: null, currency: "INR",
      pricesIncludeTax: false, lines: [], subtotal, taxTotal: 0, total: subtotal, bankAccount: null, bankIfsc: null,
    }),
    lines, ...o,
  };
};
const check = (ex: Extraction) => selfCheck(ex, DEFAULT_RULE_SETTINGS, new Date("2026-11-29"));
const codes = (ex: Extraction) => decide(check(ex).rules!).output.reasons;

describe("line layouts on real bills", () => {
  it.each([
    ["rate before GST", { qty: 4, rate: 152.38, amount: 609.52 }],
    ["scheme discount in rupees, then cash discount in %", { qty: 12, rate: 8.82, discount: 6.35, secondDiscountPct: 1.5, amount: 97.98 }],
    ["free goods", { qty: 0, freeQty: 12, rate: 80, amount: 0 }],
    ["pieces at a rounded rate", { qty: 960, rate: 0.68, discount: 29.18, amount: 618.82 }],
    ["discount off a rate that includes GST", { qty: 3, rate: 112.73, rateIncludesTax: true, discount: 77.78, amount: 248.01 }],
  ])("accepts %s", (_n, o) => expect(check(bill([line(o)])).output.mathProblems).toEqual([]));

  it.each([
    ["the rate including GST", { qty: 4, rate: 160, amount: 609.52 }],
    ["the amount including GST", { qty: 12, rate: 14.41, amount: 203.99 }],
    ["an error larger than rounding", { qty: 960, rate: 0.68, discount: 29.18, amount: 630 }],
  ])("doesn't accept %s", (_n, o) => expect(check(bill([line(o)])).output.mathProblems.length).toBeGreaterThan(0));

  it("works out the price paid per unit", () => {
    expect(effectiveRate(line({ qty: 3, rate: 112.73, rateIncludesTax: true, discount: 77.78 }))).toBeCloseTo(82.67, 2);
    expect(effectiveRate(line({ qty: 0, freeQty: 12, rate: 80 }))).toBeNull();
    expect(lineNet(line({ qty: 12, rate: 8.82, discount: 6.35, secondDiscountPct: 1.5 }))).toBe(98);
  });
});

describe("one page of a longer bill", () => {
  const page = (o: Partial<Extraction>) => bill([line({ qty: 1, rate: 10, amount: 10 })], { isPartOfLongerBill: true, ...o });
  it("asks for the other pages instead of calling the sums wrong", () => expect(codes(page({ subtotal: 500, total: 525, taxTotal: 25 }))).toEqual(["PAGES_MISSING"]));
  it("holds rather than rejects when the total is on another page", () => {
    expect(decide(check(page({ subtotal: null, total: null })).rules!).output.decision).toBe("hold");
  });
});

describe("second reading of the bill number and GSTIN", () => {
  const lines = [line({ qty: 1, rate: 10, amount: 10 })];
  const second = (invoiceNumber: string | null) => bill(lines, { secondReading: { invoiceNumber, vendorGstin: null } });
  it("holds when a digit differs", () => expect(codes(second("T25260386"))).toEqual(["ID_UNCERTAIN"]));
  it("passes when they agree or the second can't tell", () => {
    expect(codes(second("T 252603886"))).toEqual([]);
    expect(codes(second(null))).toEqual([]);
  });
  it("prefers the GSTIN whose check character is right", () => {
    expect(pickGstin("29AAGCB7383J1Z5", "29AAGCB7383J1Z4")).toBe("29AAGCB7383J1Z4");
    expect(pickGstin("29AAGCB7383J1Z4", "29AAGCB7383J1Z5")).toBe("29AAGCB7383J1Z4");
    expect(pickGstin(null, "X")).toBe("X");
  });
  it("cuts the page into two overlapping halves", async () => {
    const file = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#ddd" } }).jpeg().toBuffer();
    const doc = await getDocumentProxy(new Uint8Array(await halves((await prepareUpload([{ file, name: "a.jpg" }])).file)));
    const v = (await doc.getPage(1)).getViewport({ scale: 1 });
    expect(doc.numPages).toBe(2);
    expect(v.width / v.height).toBeCloseTo(900 / (1200 * 0.55), 1);
  });
});
