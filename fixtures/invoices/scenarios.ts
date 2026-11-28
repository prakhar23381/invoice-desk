/**
 * Demo scenarios: what each invoice PDF shows and what the pipeline should decide.
 *
 * `scripts/build-fixtures.ts` renders each scenario to a PDF and writes its
 * expected outcome to fixtures/expected/<id>.json. The eval script (Phase 2)
 * runs the pipeline on every PDF and compares against those files.
 *
 * File names are deliberately neutral (no "duplicate" or "edge case"), so the
 * problem is discovered during the run rather than given away by the name.
 */

export type Template = "classic" | "modern" | "tally" | "handwritten";
export type Decision = "approve" | "hold" | "reject";

export interface InvoiceLine {
  description: string;
  hsn: string;
  qty: number;
  unit: string;
  rate: number;
  taxRate: number;
  /** Printed amount, when it should differ from qty × rate (a deliberate error). */
  printedAmount?: number;
}

export interface Scenario {
  id: string;
  title: string;
  /** What the scenario tests, in one line (for the README and the demo script). */
  tests: string;
  core: boolean;
  file: string;
  template: Template;
  /** Render as a degraded image-only PDF, like a phone photo or office scan. */
  scanned: boolean;
  vendor: string;
  invoiceNumber: string;
  invoiceDate: string;
  dueDate?: string;
  /** PO reference exactly as printed; null when the invoice has none. */
  poRef: string | null;
  /** Line rates already include GST (common on small-vendor bills). */
  pricesIncludeTax?: boolean;
  lines: InvoiceLine[];
  /** Override bank details printed on the invoice. */
  bank?: { name: string; account: string; ifsc: string };
  /** Extra text printed on the invoice. */
  note?: string;
  expected: {
    decision: Decision;
    /** Rule codes that must appear among the decision reasons. */
    reasons: string[];
    /** For inferred PO matches: the PO that should rank first. */
    topPoCandidate?: string;
    /** For matched invoices: the PO it should be matched to. */
    matchedPo?: string;
    explanation: string;
  };
}

export const SCENARIOS: Scenario[] = [
  {
    id: "HP-1",
    title: "Clean invoice, exact PO match",
    tests: "The full pipeline end to end on a well-formed invoice.",
    core: true,
    file: "acme_inv_0587.pdf",
    template: "classic",
    scanned: false,
    vendor: "acme",
    invoiceNumber: "ACM/2026/0587",
    invoiceDate: "2026-11-20",
    dueDate: "2026-12-20",
    poRef: "PO-2026-0412",
    lines: [
      { description: "Corrugated Box 5 Ply 18x12x12 inch", hsn: "4819", qty: 2000, unit: "pcs", rate: 42.5, taxRate: 18 },
      { description: "LDPE Liner Bag - Food Grade", hsn: "3923", qty: 5000, unit: "pcs", rate: 6.2, taxRate: 18 },
      { description: "BOPP Tape 48mm x 65m", hsn: "3919", qty: 200, unit: "rolls", rate: 95, taxRate: 18 },
    ],
    expected: {
      decision: "approve",
      reasons: [],
      matchedPo: "PO-2026-0412",
      explanation: "Vendor known, PO quoted, every line matches the PO price and quantity, goods fully received, totals add up.",
    },
  },
  {
    id: "HP-2",
    title: "Small price difference within tolerance",
    tests: "Tolerances are applied with judgment, not exact matching.",
    core: false,
    file: "bharat_office_BOS-1418.pdf",
    template: "modern",
    scanned: false,
    vendor: "bharat",
    invoiceNumber: "BOS/1418/26-27",
    invoiceDate: "2026-11-17",
    dueDate: "2026-12-17",
    poRef: "PO-2026-0405",
    lines: [
      // ₹267 vs PO ₹265: +₹400 on the line (0.75%), inside the ₹500 / 2% tolerance
      { description: "Copier Paper A4 75 GSM (500 sheets)", hsn: "4802", qty: 200, unit: "reams", rate: 267, taxRate: 18 },
      { description: "Toner Cartridge 88A (compatible)", hsn: "8443", qty: 20, unit: "pcs", rate: 2450, taxRate: 18 },
    ],
    expected: {
      decision: "approve",
      reasons: ["PRICE_VARIANCE"],
      matchedPo: "PO-2026-0405",
      explanation: "Paper billed at ₹267 against ₹265 on the PO (+₹400 on the line), within tolerance, so it is approved with a note.",
    },
  },
  {
    id: "EC-1",
    title: "One PO, several invoices: the third one overbills",
    tests: "Checks the PO's billing history, not just this one invoice.",
    core: true,
    file: "coastal_coldchain_CCL-INV-1254.pdf",
    template: "modern",
    scanned: false,
    vendor: "coastal",
    invoiceNumber: "CCL/INV/1254",
    invoiceDate: "2026-11-21",
    dueDate: "2027-01-05",
    poRef: "PO-2026-0377",
    lines: [
      { description: "Reefer transport BLR-MAA lane, trips 3-20 Nov 2026", hsn: "996511", qty: 9, unit: "trips", rate: 12500, taxRate: 12 },
    ],
    expected: {
      decision: "hold",
      reasons: ["PO_OVERBILL"],
      matchedPo: "PO-2026-0377",
      explanation:
        "This invoice alone (₹1,12,500 for 9 trips) looks fine, but with the two earlier invoices (₹4,00,000) the PO is billed ₹5,12,500 against ₹5,00,000: 41 trips against 40 ordered, 2.5% over. Above the 1% tolerance, within the 5% reject limit, so a person should check.",
    },
  },
  {
    id: "EC-2",
    title: "Resubmitted invoice with a reformatted number",
    tests: "Duplicate detection that catches more than an exact match.",
    core: true,
    file: "acme_inv_542.pdf",
    template: "classic",
    scanned: false,
    vendor: "acme",
    invoiceNumber: "ACM-2026-542",
    invoiceDate: "2026-11-18",
    dueDate: "2026-12-18",
    poRef: "PO-2026-0398",
    lines: [{ description: "Stretch Film Roll 500mm 23 Micron", hsn: "3920", qty: 120, unit: "rolls", rate: 500, taxRate: 18 }],
    expected: {
      decision: "reject",
      reasons: ["DUP_EXACT"],
      matchedPo: "PO-2026-0398",
      explanation:
        "ACM-2026-542 is the same invoice number as the already-approved ACM/2026/0542 once separators and leading zeros are ignored, with the same vendor, PO and amount (₹70,800). Paying it would pay twice.",
    },
  },
  {
    id: "EC-3",
    title: "No PO number on the invoice",
    tests: "Matching under uncertainty, and knowing when to ask a person.",
    core: true,
    file: "deccan_chem_DIC-0931.pdf",
    template: "tally",
    scanned: false,
    vendor: "deccan",
    invoiceNumber: "DIC/26-27/0931",
    invoiceDate: "2026-11-12",
    dueDate: "2026-12-12",
    poRef: null,
    lines: [
      { description: "Sodium Hypochlorite Soln. 12% w/v (HDPE carboys)", hsn: "2828", qty: 3000, unit: "L", rate: 18, taxRate: 18 },
      { description: "Citric Acid Anhydrous IP", hsn: "2918", qty: 500, unit: "kg", rate: 140, taxRate: 18 },
    ],
    expected: {
      decision: "hold",
      reasons: ["PO_INFERRED"],
      topPoCandidate: "PO-2026-0389",
      explanation:
        "No PO quoted. The vendor has three open POs worth ₹1.24–1.32 lakh, so amount alone is ambiguous; line items match PO-2026-0389 exactly. Suggest it, but a person confirms.",
    },
  },
  {
    id: "EC-4",
    title: "Scanned bill, tax included in prices, a line total that is wrong",
    tests: "Handles messy input honestly instead of guessing.",
    core: true,
    file: "evergreen_scan_0047.pdf",
    template: "handwritten",
    scanned: true,
    vendor: "evergreen",
    invoiceNumber: "EAP/047",
    invoiceDate: "2026-11-19",
    poRef: "Order Ref 2026/0430",
    pricesIncludeTax: true,
    lines: [
      { description: "Basmati Rice 25kg bag", hsn: "1006", qty: 40, unit: "bags", rate: 2257.5, taxRate: 5 },
      // 1000 × 123.90 = 1,23,900 but the bill shows 1,32,900 (digits swapped)
      { description: "Toor Dal", hsn: "0713", qty: 1000, unit: "kg", rate: 123.9, taxRate: 5, printedAmount: 132900 },
      { description: "Turmeric Powder", hsn: "0910", qty: 200, unit: "kg", rate: 173.25, taxRate: 5 },
    ],
    expected: {
      decision: "hold",
      reasons: ["MATH_MISMATCH"],
      matchedPo: "PO-2026-0430",
      explanation:
        "Toor dal line shows ₹1,32,900 but 1000 × ₹123.90 = ₹1,23,900, so the lines add up to ₹2,57,850 while the bill total is ₹2,48,850. Prices include 5% GST; ex-tax they match the PO. The process flags the mismatch instead of picking a number.",
    },
  },
  {
    id: "EC-5",
    title: "Known vendor, new bank account",
    tests: "Fraud awareness: payment details changed on an invoice.",
    core: false,
    file: "fortune_facility_FFS-1124.pdf",
    template: "classic",
    scanned: false,
    vendor: "fortune",
    invoiceNumber: "FFS/1124",
    invoiceDate: "2026-11-25",
    dueDate: "2026-12-25",
    poRef: "PO-2026-0418",
    lines: [{ description: "Housekeeping Services - Peenya Plant (Nov 2026)", hsn: "998533", qty: 1, unit: "month", rate: 85000, taxRate: 18 }],
    bank: { name: "Yes Bank, MG Road", account: "029861900004412", ifsc: "YESB0000298" },
    note: "Kindly note our revised bank details below for all future payments.",
    expected: {
      decision: "hold",
      reasons: ["VENDOR_BANK_CHANGED"],
      matchedPo: "PO-2026-0418",
      explanation:
        "Everything matches the PO, but the bank account on the invoice (Yes Bank …4412) differs from the one on file (Kotak …4620). Changed bank details on an invoice are a classic payment-fraud pattern; verify with the vendor by phone before paying.",
    },
  },
  {
    id: "EC-6",
    title: "Billed for goods not yet delivered",
    tests: "3-way match: invoice vs PO vs goods received.",
    core: false,
    file: "ganga_steel_GSF-2611.pdf",
    template: "tally",
    scanned: false,
    vendor: "ganga",
    invoiceNumber: "GSF/2611",
    invoiceDate: "2026-11-22",
    dueDate: "2026-12-22",
    poRef: "PO-2026-0399",
    lines: [{ description: "MS Slotted Angle Rack 6 Tier", hsn: "9403", qty: 100, unit: "pcs", rate: 4800, taxRate: 18 }],
    expected: {
      decision: "hold",
      reasons: ["QTY_OVER_RECEIVED"],
      matchedPo: "PO-2026-0399",
      explanation: "Invoice bills 100 racks; only 60 have been received. Pay for 60 or wait for the rest to arrive.",
    },
  },
];
