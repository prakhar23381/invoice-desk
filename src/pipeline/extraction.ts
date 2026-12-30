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
  qty: z.number().nullable(),
  unit: z.string().nullable(),
  rate: money.nullable().describe("Unit price exactly as printed"),
  discountPct: z.number().nullable().describe("Discount % on this line if exactly one is printed, e.g. 10. null if none, or if there are several"),
  discount: money.nullable().describe("Total discount on this line in rupees if printed (add up trade, scheme and cash discount columns). null if none"),
  amount: money.nullable().describe("Line amount exactly as printed, even if it looks wrong"),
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
  pricesIncludeTax: z.boolean().describe("true if the invoice says rates are inclusive of GST/tax"),

  lines: z.array(ExtractedLine),

  subtotal: money.nullable().describe("Taxable value / subtotal before tax, as printed"),
  discount: money
    .nullable()
    .describe("Discount taken off the whole bill below the lines, in rupees, as a positive number. null if none. Never repeat discounts already printed on the lines, or a total of them"),
  taxes: z
    .array(z.object({ label: z.string().describe("e.g. CGST, SGST, IGST"), rate: z.number().nullable(), amount: money }))
    .describe("Each tax amount printed on the invoice"),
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
export type Extraction = z.infer<typeof Extraction>;

export const EXTRACTION_SYSTEM = `You read supplier invoices for the accounts-payable team of Kestrel Foods Pvt Ltd (the buyer), a food manufacturer in Bengaluru, India.

Transcribe; never correct.
- Copy every number exactly as printed. If a line amount does not equal qty × rate, or the lines do not add up to the total, return the printed numbers anyway. Another system checks the arithmetic.
- Keep identifiers (invoice number, PO reference, GSTIN, account number) exactly as printed, including slashes, dashes and leading zeros.
- The vendor is the seller who issued the invoice. Kestrel Foods is the buyer; never return Kestrel's details as the vendor's.
- Amounts are plain numbers: "1,59,300.00" → 159300.
- Dates as YYYY-MM-DD. Indian invoices write dates day first: 05/11/2026 is 5 November 2026.
- The pages may be phone photos: sideways, creased or stamped, and one bill can run over several pages. Read all lines across the pages, and the totals from the last page. Don't count "carried forward" amounts as lines.
- Ignore pen ticks. If a line or number is crossed out or changed by hand, return what is printed and describe the mark in readingNotes.
- Use null for anything not printed. Do not infer a PO number, due date or bank details that are not on the page.
- pricesIncludeTax is true only when the invoice says rates or prices are inclusive of GST/tax.

Sources: for each key field, copy the printed line it came from, label included (e.g. "Invoice No.: ACM/2026/0587", "Grand Total ₹1,59,300.00"). Keep it short; null when the field is not printed.

Confidence: "high" when the value is printed clearly. "medium" when readable but you have some doubt. "low" only when you had to guess (smudged, cut off, illegible handwriting). A scan or handwriting that you can still read clearly is "high" or "medium", not "low".`;

export const EXTRACTION_PROMPT = "Extract this invoice.";
