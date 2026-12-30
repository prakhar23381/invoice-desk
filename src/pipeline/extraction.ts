/**
 * What the model reads off an invoice, and the instructions it gets.
 *
 * The model transcribes; it never corrects. If a printed line amount is wrong,
 * the wrong number is what we want back, because the self-check stage is what
 * catches the error.
 */
import { z } from "zod";

const Confidence = z
  .enum(["high", "medium", "low"])
  .describe("high = printed clearly; medium = readable but some doubt; low = guessed or partly illegible");

const money = z.number().describe("Plain number in rupees, no symbols or separators, e.g. 159300.5");

export const ExtractedLine = z.object({
  description: z.string(),
  hsn: z.string().nullable().describe("HSN or SAC code if printed"),
  qty: z
    .number()
    .nullable()
    .describe("Quantity charged for, in the unit the rate is for. If the rate is per piece and the bill prints cases and pieces, this is the number of pieces. 0 if the whole line is free"),
  unit: z.string().nullable(),
  unitsPerPack: z.number().nullable().describe("Pieces in one case, box or dozen, when the bill prints it (UPC, Pack, 1x12) or the rate is per dozen (12). null if not printed"),
  freeQty: z.number().nullable().describe("Free quantity (Free, Sch Qty column), or the quantity of a line given free with amount 0. null if none"),
  rate: money.nullable().describe("Unit price exactly as printed, before GST. If the bill prints both a rate including GST and one excluding it, use the one excluding it. Never the MRP"),
  rateIncludesTax: z.boolean().describe("true only when the rate you returned includes GST because no rate before GST is printed, while the line's amount is before GST"),
  discountPct: z.number().nullable().describe("First discount % on this line, e.g. 10. null if none"),
  discount: money.nullable().describe("Discount on this line in rupees if printed. Add up trade, scheme and cash discount columns that are in rupees. null if none"),
  secondDiscountPct: z.number().nullable().describe("A further discount printed only as a %, taken off after the first one (often cash discount). null if none, or if its rupee amount is already in discount"),
  amount: money
    .nullable()
    .describe("Line amount after discounts and before GST (Taxable Amt, Net Amount), exactly as printed even if it looks wrong. If the only amount printed includes GST, return that and set pricesIncludeTax"),
  taxRate: z.number().nullable().describe("GST % for this line if printed, e.g. 18"),
});
export type ExtractedLine = z.infer<typeof ExtractedLine>;

const SourceText = z.string().nullable();

export const Extraction = z.object({
  isInvoice: z.boolean().describe("false for quotes, statements, purchase orders, receipts or anything that is not a bill to pay"),
  documentType: z.string().describe("e.g. 'tax invoice', 'bill of supply', 'quotation'"),

  vendorName: z.string().nullable().describe("The seller who issued the invoice (not the buyer)"),
  vendorGstin: z.string().nullable().describe("Seller's 15-character GSTIN exactly as printed"),
  vendorAddress: z.string().nullable(),

  invoiceNumber: z.string().nullable().describe("Exactly as printed, keeping slashes, dashes and leading zeros"),
  invoiceDate: z.string().nullable().describe("ISO date YYYY-MM-DD"),
  dueDate: z.string().nullable().describe("ISO date YYYY-MM-DD, only if printed"),
  poReference: z
    .string()
    .nullable()
    .describe("Buyer's purchase order / order reference exactly as printed (e.g. 'PO-2026-0412', 'Order Ref 2026/0430'); null if none"),
  currency: z.string().describe("ISO code, INR if amounts are in rupees"),
  pricesIncludeTax: z.boolean().describe("true only if the line amounts you returned include GST. false when a taxable amount is printed for each line"),
  isPartOfLongerBill: z
    .boolean()
    .describe("true only if some of the bill's lines or its totals are on pages that are not here: the lines start or stop partway, 'Continued' or 'Carried forward' with nothing after it, or totals without their lines. false if all lines and the total are here, even if it says Page 1 of 2"),
  changedByHand: z
    .string()
    .nullable()
    .describe("Lines or numbers crossed out, overwritten or corrected by hand, in one short sentence (e.g. 'Line 3 crossed out; total rewritten as 850'). null if none. Ticks, signatures, stamps, dates and the customer's own sums beside the bill don't count"),

  lines: z.array(ExtractedLine),

  subtotal: money.nullable().describe("Taxable value / subtotal before tax, as printed"),
  discount: money
    .nullable()
    .describe("Discount taken off the whole bill below the lines, in rupees, as a positive number. null if none. Never repeat discounts already printed on the lines, or a total of them"),
  taxes: z
    .array(z.object({ label: z.string().describe("e.g. CGST, SGST, IGST"), rate: z.number().nullable(), amount: money }))
    .describe("Each tax amount printed on the invoice"),
  afterTaxDeduction: money
    .nullable()
    .describe("Money taken off after GST: credit note, wallet balance, damage or display claim. Rupees, positive. null if none. Not round-off"),
  taxTotal: money.nullable().describe("Total tax as printed, or the sum of the printed tax amounts"),
  total: money.nullable().describe("Grand total payable as printed"),

  bankAccount: z.string().nullable().describe("Seller's bank account number, digits only"),
  bankIfsc: z.string().nullable(),
  bankName: z.string().nullable(),

  confidence: z.object({
    vendor: Confidence,
    invoiceNumber: Confidence,
    invoiceDate: Confidence,
    poReference: Confidence.describe("high if clearly absent"),
    lines: Confidence,
    totals: Confidence,
    bankDetails: Confidence.describe("high if clearly absent"),
  }),
  /**
   * Where key fields were read from: the printed text, copied as it appears
   * (one short line, e.g. "Invoice No: ACM/2026/0587"). Shown next to each
   * field in the run view so a reviewer can check the reading. Extractions
   * saved before 29 Nov have no sources.
   */
  sources: z
    .object({
      vendorName: SourceText,
      invoiceNumber: SourceText,
      invoiceDate: SourceText,
      poReference: SourceText,
      total: SourceText,
      bankAccount: SourceText,
    })
    .describe("The printed text each field was read from, copied exactly, one short line each (label and value). null if not printed"),
  readingNotes: z
    .array(z.string())
    .describe("Short notes on anything hard to read, handwritten, overwritten or ambiguous. Empty if none."),
});
export type Extraction = z.infer<typeof Extraction> & {
  /** Second reading of the bill number and GSTIN, made only for scans and photos (see stages/second-look.ts). */
  secondReading?: { invoiceNumber: string | null; vendorGstin: string | null };
};

export const EXTRACTION_SYSTEM = `You read supplier invoices for the accounts-payable team of Kestrel Foods Pvt Ltd (the buyer), a food manufacturer in Bengaluru, India.

Transcribe; never correct.
- Copy every number exactly as printed. If a line amount does not equal qty × rate, or the lines do not add up to the total, return the printed numbers anyway. Another system checks the arithmetic.
- Keep identifiers (invoice number, PO reference, GSTIN, account number) exactly as printed, including slashes, dashes and leading zeros.
- The vendor is the seller who issued the invoice. Kestrel Foods is the buyer; never return Kestrel's details as the vendor's.
- Amounts are plain numbers: "1,59,300.00" → 159300.
- Dates as YYYY-MM-DD. Indian invoices write dates day first: 05/11/2026 is 5 November 2026.
- The pages may be phone photos: sideways, creased or stamped, and one bill can run over several pages. Read all lines across the pages, and the totals from the last page. Don't count "carried forward" amounts as lines.
- Ignore pen ticks. If a line or number is crossed out or changed by hand, return what is printed and describe the mark in changedByHand.
- Use null for anything not printed. Do not infer a PO number, due date or bank details that are not on the page.
- Bills often print several rate and amount columns. Match numbers to their column headings and prefer the ones before GST: "RATE (Excl. GST)" over "RATE (Including GST)", "Taxable Amt" or "Gross Amt" over an "Amount" or "Net Value" that has GST added.
- pricesIncludeTax is true only when the line amounts you return have GST in them.
- Return every line, including free items, and never return a tax summary or HSN summary row as a line.
- Copy the bill number and GSTIN character by character, taking care with repeated digits and with letters that look like digits (I and 1, O and 0).

Sources: for each key field, copy the printed line it came from, label included (e.g. "Invoice No.: ACM/2026/0587", "Grand Total ₹1,59,300.00"). Keep it short; null when the field is not printed.

Confidence: "high" when the value is printed clearly. "medium" when readable but you have some doubt. "low" only when you had to guess (smudged, cut off, illegible handwriting). A scan or handwriting that you can still read clearly is "high" or "medium", not "low".`;

export const EXTRACTION_PROMPT = "Extract this invoice.";
