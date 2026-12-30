import type { Extraction } from "../src/pipeline/extraction";

export interface GroundTruth {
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

/** The model's answer if it read every ground-truth field perfectly. */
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
    isPartOfLongerBill: false,
    changedByHand: null,
    afterTaxDeduction: null,
    lines: gt.lines.map((l) => ({ ...l, hsn: null, taxRate: null, unitsPerPack: null, freeQty: null, rateIncludesTax: false, discountPct: null, discount: null, secondDiscountPct: null })),
    subtotal: gt.subtotal,
    discount: null,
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
