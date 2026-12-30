/** Column layouts seen on real Indian distributor bills. The numbers are from real bills; names are left out. */
import { describe, expect, it } from "vitest";
import { DEFAULT_RULE_SETTINGS } from "../src/lib/settings";
import { effectiveRate, lineNet } from "../src/pipeline/discount";
import type { Extraction, ExtractedLine } from "../src/pipeline/extraction";
import { decide } from "../src/pipeline/stages/decide";
import { halves, pickGstin } from "../src/pipeline/stages/second-look";
import { settleLine } from "../src/pipeline/settle";
import { lookalikeKey } from "../src/lib/invoice-number";
import { selfCheck } from "../src/pipeline/stages/self-check";
import { prepareUpload } from "../src/server/upload";
import { toExtraction } from "./helpers";
import { getDocumentProxy } from "unpdf";
import sharp from "sharp";

const line = (o: Partial<ExtractedLine>): ExtractedLine => ({
  description: "Item", hsn: null, qty: null, unit: "pcs", unitsPerPack: null, freeQty: null, rate: null, rateIncludesTax: false, discountPct: null, discount: null,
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

describe("cases, dozens and unmarked GST", () => {
  it("settles a rate with GST and a discount without it", () => {
    const { line: settled } = settleLine(line({ qty: 1, rate: 218.2, taxRate: 18, rateIncludesTax: true, discount: 11.1, amount: 173.81 }));
    expect(settled).toMatchObject({ rateIncludesTax: false, discount: 11.1 });
    expect(settled.rate).toBeCloseTo(184.92, 2);
  });
  it.each([
    ["cases at a per-piece rate", { qty: 5, unitsPerPack: 12, rate: 103.34, amount: 6200.4 }, { qty: 60, rate: 103.34 }],
    ["pieces at a per-dozen rate", { qty: 24, unitsPerPack: 12, rate: 120, amount: 240 }, { qty: 24, rate: 10 }],
    ["a rate that includes GST without saying so", { qty: 36, rate: 6.36, discount: 26.23, amount: 193.08 }, { rateIncludesTax: true }],
  ])("settles %s and says so", (_n, o, expected) => {
    const { line: settled, note } = settleLine(line(o));
    expect(settled).toMatchObject(expected);
    expect(note).toBeTruthy();
    expect(check(bill([settled])).output.mathProblems).toEqual([]);
  });
  it("takes the closer explanation when a small discount lets both fit", () => {
    const { line: settled } = settleLine(line({ qty: 1, rate: 118, taxRate: 18, discount: 2, amount: 98 }));
    expect(settled.rate).toBeCloseTo(100, 2);
  });
  it("leaves a line alone when it works as read, or when nothing explains it", () => {
    const right = line({ qty: 2, unitsPerPack: 12, rate: 50, amount: 100 });
    const wrong = line({ qty: 5, unitsPerPack: 12, rate: 103.34, amount: 7000 });
    expect(settleLine(right).line).toBe(right);
    expect(settleLine(wrong).line).toBe(wrong);
  });
});

describe("what a person must look at", () => {
  const ok = line({ qty: 1, rate: 10, amount: 10 });
  it("holds a line whose quantity can't be checked against a rate", () => {
    expect(codes(bill([ok, line({ qty: 6, rate: null, amount: 60 })]))).toEqual(["LINE_UNCHECKED"]);
  });
  it("holds a bill with lines crossed out by hand", () => expect(codes(bill([ok], { changedByHand: "Line 1 crossed out." }))).toEqual(["CHANGED_BY_HAND"]));
  it("accepts free goods printed with their normal rate", () => expect(codes(bill([ok, line({ qty: 4, rate: 20, amount: 0 })]))).toEqual([]));
  it("takes a credit note off after GST", () => {
    const o = { subtotal: 2038.01, taxTotal: 348.36, afterTaxDeduction: 40, total: 2346 };
    const l = line({ qty: 1, rate: 2038.01, amount: 2038.01 });
    expect(codes(bill([l], o))).toEqual([]);
    expect(codes(bill([l], { ...o, afterTaxDeduction: null }))).toEqual(["MATH_MISMATCH"]);
  });
  it("sees I and 1 as the same when looking for duplicates", () => {
    expect(lookalikeKey("BG-25-I040275")).toBe(lookalikeKey("BG-25-1040275"));
    expect(lookalikeKey("BG-25-I040275")).not.toBe(lookalikeKey("BG-25-I040276"));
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
    expect(pickGstin(null, "29AAGCB7383J1Z4")).toBeNull();
  });
  it("cuts the page into two overlapping halves", async () => {
    const file = await sharp({ create: { width: 900, height: 1200, channels: 3, background: "#ddd" } }).jpeg().toBuffer();
    const doc = await getDocumentProxy(new Uint8Array(await halves((await prepareUpload([{ file, name: "a.jpg" }])).file)));
    const v = (await doc.getPage(1)).getViewport({ scale: 1 });
    expect(doc.numPages).toBe(2);
    expect(v.width / v.height).toBeCloseTo(900 / (1200 * 0.55), 1);
  });
});
