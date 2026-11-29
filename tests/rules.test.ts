/**
 * Runs stages 4–7 (self-check, vendor match, PO match, decide) on each
 * scenario's ground-truth fields — i.e. assuming a perfect extraction — and
 * checks the expected decision and reasons. No AI, no database.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fixtureReferenceData } from "../fixtures/seed/reference";
import { SCENARIOS } from "../fixtures/invoices/scenarios";
import { DEFAULT_RULE_SETTINGS } from "../src/lib/settings";
import type { Extraction } from "../src/pipeline/extraction";
import { decide } from "../src/pipeline/stages/decide";
import { poMatch } from "../src/pipeline/stages/po-match";
import { selfCheck } from "../src/pipeline/stages/self-check";
import { vendorMatch } from "../src/pipeline/stages/vendor-match";
import type { ReferenceData, RuleOutcome } from "../src/pipeline/types";

const NOW = new Date("2026-11-29T12:00:00+05:30");

interface GroundTruth {
  vendorName: string;
  vendorGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate: string | null;
  poReference: string | null;
  currency: string;
  pricesIncludeTax: boolean;
  lines: { description: string; qty: number; unit: string; rate: number; amount: number }[];
  subtotal: number;
  taxTotal: number;
  total: number;
  bankAccount: string | null;
  bankIfsc: string | null;
}

export function toExtraction(gt: GroundTruth): Extraction {
  return {
    isInvoice: true,
    documentType: "tax invoice",
    vendorName: gt.vendorName,
    vendorGstin: gt.vendorGstin,
    vendorAddress: null,
    invoiceNumber: gt.invoiceNumber,
    invoiceDate: gt.invoiceDate,
    dueDate: gt.dueDate,
    poReference: gt.poReference,
    currency: gt.currency,
    pricesIncludeTax: gt.pricesIncludeTax,
    lines: gt.lines.map((l) => ({ ...l, hsn: null, taxRate: null })),
    subtotal: gt.subtotal,
    taxes: [],
    taxTotal: gt.taxTotal,
    total: gt.total,
    bankAccount: gt.bankAccount,
    bankIfsc: gt.bankIfsc,
    bankName: null,
    confidence: { vendor: "high", invoiceNumber: "high", invoiceDate: "high", poReference: "high", lines: "high", totals: "high", bankDetails: "high" },
    sources: { vendorName: null, invoiceNumber: null, invoiceDate: null, poReference: null, total: null, bankAccount: null },
    readingNotes: [],
  };
}

function check(ex: Extraction, ref: ReferenceData) {
  const rules: RuleOutcome[] = [];
  const sc = selfCheck(ex, DEFAULT_RULE_SETTINGS, NOW);
  rules.push(...(sc.rules ?? []));
  const vm = vendorMatch(ex, ref);
  rules.push(...(vm.rules ?? []));
  let pm;
  if (vm.output.vendor) {
    pm = poMatch({
      ex,
      vendor: vm.output.vendor,
      invoiceNumberNorm: sc.output.invoiceNumberNorm,
      netSubtotal: sc.output.netSubtotal,
      ref,
      settings: DEFAULT_RULE_SETTINGS,
    });
    rules.push(...(pm.rules ?? []));
  }
  return { decision: decide(rules).output, po: pm?.output, rules };
}

describe("rules on ground-truth extraction", () => {
  for (const s of SCENARIOS) {
    it(`${s.id}: ${s.expected.decision} ${s.expected.reasons.join(",")}`, () => {
      const expected = JSON.parse(readFileSync(`fixtures/expected/${s.id}.json`, "utf8"));
      const { decision, po } = check(toExtraction(expected.groundTruth), fixtureReferenceData());
      expect(decision.decision).toBe(s.expected.decision);
      expect([...decision.reasons].sort()).toEqual([...s.expected.reasons].sort());
      if (s.expected.matchedPo) expect(po?.po?.poNumber).toBe(s.expected.matchedPo);
      if (s.expected.topPoCandidate) expect(po?.candidates[0]?.poNumber).toBe(s.expected.topPoCandidate);
    });
  }
});

describe("rules beyond the scenarios", () => {
  const ref = fixtureReferenceData();
  const hp1 = () => toExtraction(JSON.parse(readFileSync("fixtures/expected/HP-1.json", "utf8")).groundTruth);

  it("rejects an unknown vendor", () => {
    const ex = { ...hp1(), vendorName: "Totally New Traders", vendorGstin: null };
    expect(check(ex, ref).decision).toMatchObject({ decision: "reject", reasons: ["VENDOR_UNKNOWN"] });
  });

  it("rejects an invoice against a closed PO", () => {
    const ex = { ...hp1(), vendorName: "Horizon IT Services Pvt Ltd", vendorGstin: ref.vendors.find((v) => v.id === "horizon")!.taxId, poReference: "PO-2026-0301", invoiceNumber: "HZN/0999" };
    expect(check(ex, ref).decision.reasons).toContain("PO_CLOSED");
  });

  it("holds when the quoted PO doesn't exist", () => {
    const ex = { ...hp1(), poReference: "PO-2026-9999" };
    expect(check(ex, ref).decision).toMatchObject({ decision: "hold", reasons: ["PO_NOT_FOUND"] });
  });

  it("holds a price above tolerance", () => {
    const ex = hp1();
    ex.lines[0] = { ...ex.lines[0], rate: 45, amount: 90000 };
    ex.subtotal = ex.subtotal! + 5000;
    ex.taxTotal = ex.subtotal * 0.18;
    ex.total = ex.subtotal + ex.taxTotal;
    const { decision } = check(ex, ref);
    expect(decision.decision).toBe("hold");
    expect(decision.reasons).toContain("PRICE_VARIANCE");
  });

  it("holds low-confidence key fields", () => {
    const ex = hp1();
    ex.confidence.totals = "low";
    expect(check(ex, ref).decision).toMatchObject({ decision: "hold", reasons: ["EXTRACT_LOW_CONF"] });
  });

  it("holds a suspected duplicate (same amount, different number, within the window)", () => {
    const original = JSON.parse(readFileSync("fixtures/expected/EC-2.json", "utf8")).groundTruth;
    const ex = { ...toExtraction(original), invoiceNumber: "ACM/2026/0601", poReference: null };
    expect(check(ex, ref).decision.reasons).toContain("DUP_SUSPECT");
  });

  it("holds a future-dated invoice", () => {
    const ex = { ...hp1(), invoiceDate: "2027-01-15" };
    expect(check(ex, ref).decision.reasons).toContain("DATE_INVALID");
  });
});

describe("reviewer links a PO (relink_po re-check)", () => {
  const ref = fixtureReferenceData();
  const ec3 = () => toExtraction(JSON.parse(readFileSync("fixtures/expected/EC-3.json", "utf8")).groundTruth);
  const relink = (ex: Extraction, poNumber: string) => {
    const vendor = vendorMatch(ex, ref).output.vendor!;
    const sc = selfCheck(ex, DEFAULT_RULE_SETTINGS, NOW);
    return poMatch({
      ex,
      vendor,
      invoiceNumberNorm: sc.output.invoiceNumberNorm,
      netSubtotal: sc.output.netSubtotal,
      ref,
      settings: DEFAULT_RULE_SETTINGS,
      forcePoId: ref.purchaseOrders.find((p) => p.poNumber === poNumber)!.id,
    });
  };

  it("confirming the suggested PO clears the hold", () => {
    const pm = relink(ec3(), "PO-2026-0389");
    expect(pm.output.method).toBe("manual");
    expect(decide(pm.rules ?? []).output.decision).toBe("approve");
  });

  it("linking a PO that doesn't fit is still checked", () => {
    const pm = relink(ec3(), "PO-2026-0421");
    expect(decide(pm.rules ?? []).output.decision).not.toBe("approve");
  });

  it("refuses another vendor's PO", () => {
    expect(() => relink(ec3(), "PO-2026-0412")).toThrow(/different vendor/);
  });
});
