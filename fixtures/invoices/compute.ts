/**
 * Turns a scenario into the numbers printed on its invoice, and into the
 * ground truth an extraction should return.
 */
import { BUYER, vendorByKey, vendorGstin, type VendorSeed } from "../seed/data";
import { round2 } from "../../src/lib/money";
import type { Scenario } from "./scenarios";

export interface TaxLine {
  label: string; // "CGST @ 9%"
  rate: number;
  amount: number;
}

export interface RenderedLine {
  no: number;
  description: string;
  hsn: string;
  qty: number;
  unit: string;
  rate: number;
  taxRate: number;
  /** Correct amount (qty × rate). */
  amount: number;
  /** Amount printed on the invoice (differs only when a scenario plants an error). */
  printedAmount: number;
}

export interface InvoiceDoc {
  scenario: Scenario;
  vendor: VendorSeed;
  vendorGstin: string;
  buyer: typeof BUYER;
  interState: boolean;
  lines: RenderedLine[];
  /** Taxable value (ex-GST). */
  subtotal: number;
  taxes: TaxLine[];
  taxTotal: number;
  /** Grand total as printed. */
  total: number;
  bank: { name: string; account: string; ifsc: string };
}

export function buildInvoiceDoc(scenario: Scenario): InvoiceDoc {
  const vendor = vendorByKey(scenario.vendor);
  const interState = vendor.stateCode !== BUYER.stateCode;

  const lines: RenderedLine[] = scenario.lines.map((l, i) => {
    const amount = round2(l.qty * l.rate);
    return { no: i + 1, ...l, amount, printedAmount: l.printedAmount ?? amount };
  });

  // Group taxable value by GST rate.
  const byRate = new Map<number, number>();
  for (const l of lines) {
    const taxable = scenario.pricesIncludeTax ? l.amount / (1 + l.taxRate / 100) : l.amount;
    byRate.set(l.taxRate, (byRate.get(l.taxRate) ?? 0) + taxable);
  }

  const taxes: TaxLine[] = [];
  let subtotal = 0;
  for (const [rate, taxableRaw] of byRate) {
    const taxable = round2(taxableRaw);
    subtotal += taxable;
    const tax = round2((taxable * rate) / 100);
    if (interState) {
      taxes.push({ label: `IGST @ ${rate}%`, rate, amount: tax });
    } else {
      const half = round2(tax / 2);
      taxes.push({ label: `CGST @ ${rate / 2}%`, rate: rate / 2, amount: half });
      taxes.push({ label: `SGST @ ${rate / 2}%`, rate: rate / 2, amount: round2(tax - half) });
    }
  }
  subtotal = round2(subtotal);
  const taxTotal = round2(taxes.reduce((s, t) => s + t.amount, 0));
  const total = round2(subtotal + taxTotal);

  return {
    scenario,
    vendor,
    vendorGstin: vendorGstin(vendor),
    buyer: BUYER,
    interState,
    lines,
    subtotal,
    taxes,
    taxTotal,
    total,
    bank: scenario.bank ?? { name: vendor.bankName, account: vendor.bankAccount, ifsc: vendor.bankIfsc },
  };
}

/** What a perfect extraction of this invoice would return. */
export function groundTruth(doc: InvoiceDoc) {
  const s = doc.scenario;
  return {
    vendorName: doc.vendor.name,
    vendorGstin: doc.vendorGstin,
    invoiceNumber: s.invoiceNumber,
    invoiceDate: s.invoiceDate,
    // Only the classic and modern layouts print a due date; Tally shows payment terms in days.
    dueDate: s.template === "classic" || s.template === "modern" ? (s.dueDate ?? null) : null,
    poReference: s.poRef,
    currency: "INR",
    pricesIncludeTax: Boolean(s.pricesIncludeTax),
    lines: doc.lines.map((l) => ({
      description: l.description,
      qty: l.qty,
      unit: l.unit,
      rate: l.rate,
      amount: l.printedAmount,
    })),
    subtotal: doc.subtotal,
    taxTotal: doc.taxTotal,
    total: doc.total,
    bankAccount: doc.bank.account,
    bankIfsc: doc.bank.ifsc,
  };
}
