/**
 * Reference data the pipeline checks invoices against: the buyer company,
 * its vendor master, purchase orders, goods receipts and earlier invoices.
 *
 * Everything here is fictional. Records are linked by short keys
 * (e.g. vendor "acme"); the seed script turns them into database rows.
 *
 * Amounts on POs are net of GST (the normal convention). Tax is added on
 * invoices: CGST + SGST when the vendor is in Karnataka (same state as the
 * buyer), IGST otherwise.
 */
import { makeGstin } from "../../src/lib/gstin";

export const BUYER = {
  name: "Kestrel Foods Pvt Ltd",
  address: ["Plot 14, Peenya Industrial Area, Phase 2", "Bengaluru, Karnataka 560058"],
  stateCode: "29",
  gstin: makeGstin("29", "AAKCK1209N"),
  email: "accounts.payable@kestrelfoods.example",
};

export interface VendorSeed {
  key: string;
  name: string;
  aliases: string[];
  stateCode: string;
  pan: string;
  address: string[];
  phone: string;
  email: string;
  bankName: string;
  bankAccount: string;
  bankIfsc: string;
  paymentTermsDays: number;
  active: boolean;
}

export const VENDORS: VendorSeed[] = [
  {
    key: "acme",
    name: "Acme Packaging Solutions Pvt Ltd",
    aliases: ["Acme Packaging", "Acme Packaging Solutions"],
    stateCode: "29",
    pan: "AAKCA4821M",
    address: ["No. 221, 4th Main, KIADB Industrial Area", "Bommasandra, Bengaluru 560099"],
    phone: "+91 80 4112 7788",
    email: "billing@acmepack.example",
    bankName: "HDFC Bank, Bommasandra",
    bankAccount: "50200048213377",
    bankIfsc: "HDFC0001234",
    paymentTermsDays: 30,
    active: true,
  },
  {
    key: "bharat",
    name: "Bharat Office Supplies",
    aliases: ["Bharat Office Supply", "BOS"],
    stateCode: "27",
    pan: "AACFB7310Q",
    address: ["Unit 7, Shree Ganesh Industrial Estate", "Andheri East, Mumbai 400093"],
    phone: "+91 22 2836 4410",
    email: "accounts@bharatoffice.example",
    bankName: "ICICI Bank, Andheri East",
    bankAccount: "001205021884",
    bankIfsc: "ICIC0000012",
    paymentTermsDays: 30,
    active: true,
  },
  {
    key: "coastal",
    name: "Coastal Cold Chain Logistics Pvt Ltd",
    aliases: ["Coastal Cold Chain", "CCL Logistics"],
    stateCode: "33",
    pan: "AAHCC5562R",
    address: ["Old No. 18, New No. 42, GST Road", "Guindy, Chennai 600032"],
    phone: "+91 44 4590 2231",
    email: "invoices@coastalcold.example",
    bankName: "Axis Bank, Guindy",
    bankAccount: "921020034518890",
    bankIfsc: "UTIB0000081",
    paymentTermsDays: 45,
    active: true,
  },
  {
    key: "deccan",
    name: "Deccan Industrial Chemicals Ltd",
    aliases: ["Deccan Industrial Chemicals", "DIC Ltd"],
    stateCode: "36",
    pan: "AABCD3398L",
    address: ["Plot 31, IDA Nacharam", "Hyderabad, Telangana 500076"],
    phone: "+91 40 2715 0098",
    email: "sales@deccanchem.example",
    bankName: "State Bank of India, Nacharam",
    bankAccount: "38912045671",
    bankIfsc: "SBIN0020456",
    paymentTermsDays: 30,
    active: true,
  },
  {
    key: "evergreen",
    name: "Evergreen Agro Produce LLP",
    aliases: ["Evergreen Agro", "Evergreen Agro Produce"],
    stateCode: "29",
    pan: "AAJFE6604G",
    address: ["APMC Yard, Shop No. 112", "Yeshwanthpur, Bengaluru 560022"],
    phone: "+91 98450 22714",
    email: "evergreenagro@example.com",
    bankName: "Canara Bank, Yeshwanthpur",
    bankAccount: "0412201004587",
    bankIfsc: "CNRB0000412",
    paymentTermsDays: 15,
    active: true,
  },
  {
    key: "fortune",
    name: "Fortune Facility Services Pvt Ltd",
    aliases: ["Fortune Facility Services", "Fortune FM"],
    stateCode: "29",
    pan: "AADCF9127H",
    address: ["2nd Floor, Brigade Arcade, 80 Feet Road", "Koramangala, Bengaluru 560034"],
    phone: "+91 80 4093 6612",
    email: "accounts@fortunefm.example",
    bankName: "Kotak Mahindra Bank, Koramangala",
    bankAccount: "7311954620",
    bankIfsc: "KKBK0008045",
    paymentTermsDays: 30,
    active: true,
  },
  {
    key: "ganga",
    name: "Ganga Steel Fabricators",
    aliases: ["Ganga Steel", "GSF"],
    stateCode: "09",
    pan: "AAGFG2245D",
    address: ["C-46, Sector 63", "Noida, Uttar Pradesh 201301"],
    phone: "+91 120 455 9021",
    email: "dispatch@gangasteel.example",
    bankName: "Punjab National Bank, Sector 63 Noida",
    bankAccount: "0751002100045671",
    bankIfsc: "PUNB0075100",
    paymentTermsDays: 30,
    active: true,
  },
  {
    key: "horizon",
    name: "Horizon IT Services Pvt Ltd",
    aliases: ["Horizon IT", "Horizon IT Services"],
    stateCode: "27",
    pan: "AAECH8834B",
    address: ["Office 504, Teerth Technospace", "Baner, Pune 411045"],
    phone: "+91 20 6720 1144",
    email: "billing@horizonit.example",
    bankName: "HDFC Bank, Baner",
    bankAccount: "50200061234455",
    bankIfsc: "HDFC0000060",
    paymentTermsDays: 30,
    active: true,
  },
];

export const vendorGstin = (v: VendorSeed) => makeGstin(v.stateCode, v.pan);
export const vendorByKey = (key: string) => {
  const v = VENDORS.find((x) => x.key === key);
  if (!v) throw new Error(`Unknown vendor key: ${key}`);
  return v;
};

export interface PoLineSeed {
  sku: string;
  hsn: string;
  description: string;
  qty: number;
  unit: string;
  unitPrice: number;
  taxRate: number; // GST %
}

export interface PoSeed {
  poNumber: string;
  vendor: string;
  issuedAt: string; // ISO date
  status: "open" | "closed";
  lines: PoLineSeed[];
}

export const PURCHASE_ORDERS: PoSeed[] = [
  // HP-1: clean match
  {
    poNumber: "PO-2026-0412",
    vendor: "acme",
    issuedAt: "2026-11-03",
    status: "open",
    lines: [
      { sku: "PKG-CB5-181212", hsn: "4819", description: "Corrugated box, 5-ply, 18x12x12 in", qty: 2000, unit: "pcs", unitPrice: 42.5, taxRate: 18 },
      { sku: "PKG-LNR-FG", hsn: "3923", description: "Food-grade LDPE liner bag", qty: 5000, unit: "pcs", unitPrice: 6.2, taxRate: 18 },
      { sku: "PKG-TAPE-48", hsn: "3919", description: "BOPP packing tape, 48 mm x 65 m", qty: 200, unit: "rolls", unitPrice: 95, taxRate: 18 },
    ],
  },
  // EC-2: already fully billed by ACM/2026/0542
  {
    poNumber: "PO-2026-0398",
    vendor: "acme",
    issuedAt: "2026-10-14",
    status: "open",
    lines: [
      { sku: "PKG-SF-500", hsn: "3920", description: "Stretch film roll, 500 mm, 23 micron", qty: 120, unit: "rolls", unitPrice: 500, taxRate: 18 },
    ],
  },
  // HP-2: price within tolerance
  {
    poNumber: "PO-2026-0405",
    vendor: "bharat",
    issuedAt: "2026-11-05",
    status: "open",
    lines: [
      { sku: "OFF-A4-75", hsn: "4802", description: "A4 copier paper, 75 gsm (ream of 500)", qty: 200, unit: "reams", unitPrice: 265, taxRate: 18 },
      { sku: "OFF-TNR-88A", hsn: "8443", description: "Toner cartridge, HP 88A compatible", qty: 20, unit: "pcs", unitPrice: 2450, taxRate: 18 },
    ],
  },
  // EC-1: ₹5,00,000 service PO split across several invoices
  {
    poNumber: "PO-2026-0377",
    vendor: "coastal",
    issuedAt: "2026-09-22",
    status: "open",
    lines: [
      { sku: "LOG-RT-BLR-MAA", hsn: "996511", description: "Refrigerated road transport, Bengaluru–Chennai lane (per trip)", qty: 40, unit: "trips", unitPrice: 12500, taxRate: 12 },
    ],
  },
  // EC-3: three open POs from the same vendor with similar totals
  {
    poNumber: "PO-2026-0355",
    vendor: "deccan",
    issuedAt: "2026-10-08",
    status: "open",
    lines: [
      { sku: "CHM-NAOH-FLK", hsn: "2815", description: "Caustic soda flakes", qty: 2000, unit: "kg", unitPrice: 48, taxRate: 18 },
      { sku: "CHM-HCL-30", hsn: "2806", description: "Hydrochloric acid 30%", qty: 1500, unit: "L", unitPrice: 22, taxRate: 18 },
    ],
  },
  {
    poNumber: "PO-2026-0389",
    vendor: "deccan",
    issuedAt: "2026-10-21",
    status: "open",
    lines: [
      { sku: "CHM-NAOCL-12", hsn: "2828", description: "Sodium hypochlorite 12%", qty: 3000, unit: "L", unitPrice: 18, taxRate: 18 },
      { sku: "CHM-CITRIC", hsn: "2918", description: "Citric acid", qty: 500, unit: "kg", unitPrice: 140, taxRate: 18 },
    ],
  },
  {
    poNumber: "PO-2026-0421",
    vendor: "deccan",
    issuedAt: "2026-11-06",
    status: "open",
    lines: [
      { sku: "CHM-NAOH-FLK", hsn: "2815", description: "Caustic soda flakes", qty: 1000, unit: "kg", unitPrice: 48, taxRate: 18 },
      { sku: "CHM-PAA-15", hsn: "2915", description: "Peracetic acid 15%", qty: 400, unit: "kg", unitPrice: 210, taxRate: 18 },
    ],
  },
  // EC-4: scanned, tax-inclusive invoice
  {
    poNumber: "PO-2026-0430",
    vendor: "evergreen",
    issuedAt: "2026-11-09",
    status: "open",
    lines: [
      { sku: "AGR-BAS-25", hsn: "1006", description: "Basmati rice, 25 kg bag", qty: 40, unit: "bags", unitPrice: 2150, taxRate: 5 },
      { sku: "AGR-TOOR", hsn: "0713", description: "Toor dal", qty: 1000, unit: "kg", unitPrice: 118, taxRate: 5 },
      { sku: "AGR-TUR-PWD", hsn: "0910", description: "Turmeric powder", qty: 200, unit: "kg", unitPrice: 165, taxRate: 5 },
    ],
  },
  // EC-5: bank details changed
  {
    poNumber: "PO-2026-0418",
    vendor: "fortune",
    issuedAt: "2026-11-01",
    status: "open",
    lines: [
      { sku: "FM-HK-MONTH", hsn: "998533", description: "Housekeeping services, Peenya plant — November 2026", qty: 1, unit: "month", unitPrice: 85000, taxRate: 18 },
    ],
  },
  // EC-6: billed for more than was received
  {
    poNumber: "PO-2026-0399",
    vendor: "ganga",
    issuedAt: "2026-10-15",
    status: "open",
    lines: [
      { sku: "STL-RACK-6T", hsn: "9403", description: "MS slotted angle storage rack, 6-tier", qty: 100, unit: "pcs", unitPrice: 4800, taxRate: 18 },
    ],
  },
  // Background data, not used by a scenario
  {
    poNumber: "PO-2026-0301",
    vendor: "horizon",
    issuedAt: "2026-08-02",
    status: "closed",
    lines: [
      { sku: "IT-AMC-LAPTOP", hsn: "998713", description: "Laptop annual maintenance contract (60 units)", qty: 1, unit: "year", unitPrice: 140000, taxRate: 18 },
    ],
  },
  {
    poNumber: "PO-2026-0426",
    vendor: "horizon",
    issuedAt: "2026-11-07",
    status: "open",
    lines: [
      { sku: "IT-FW-LIC", hsn: "997331", description: "Firewall licence renewal, 1 year", qty: 1, unit: "year", unitPrice: 96000, taxRate: 18 },
    ],
  },
];

export interface GoodsReceiptSeed {
  poNumber: string;
  sku: string;
  qtyReceived: number;
  receivedAt: string;
}

/** Service POs (transport, housekeeping, IT) have no goods receipts. */
export const GOODS_RECEIPTS: GoodsReceiptSeed[] = [
  { poNumber: "PO-2026-0412", sku: "PKG-CB5-181212", qtyReceived: 2000, receivedAt: "2026-11-14" },
  { poNumber: "PO-2026-0412", sku: "PKG-LNR-FG", qtyReceived: 5000, receivedAt: "2026-11-14" },
  { poNumber: "PO-2026-0412", sku: "PKG-TAPE-48", qtyReceived: 200, receivedAt: "2026-11-14" },
  { poNumber: "PO-2026-0398", sku: "PKG-SF-500", qtyReceived: 120, receivedAt: "2026-10-24" },
  { poNumber: "PO-2026-0405", sku: "OFF-A4-75", qtyReceived: 200, receivedAt: "2026-11-12" },
  { poNumber: "PO-2026-0405", sku: "OFF-TNR-88A", qtyReceived: 20, receivedAt: "2026-11-12" },
  { poNumber: "PO-2026-0355", sku: "CHM-NAOH-FLK", qtyReceived: 2000, receivedAt: "2026-10-19" },
  { poNumber: "PO-2026-0355", sku: "CHM-HCL-30", qtyReceived: 1500, receivedAt: "2026-10-19" },
  { poNumber: "PO-2026-0389", sku: "CHM-NAOCL-12", qtyReceived: 3000, receivedAt: "2026-11-02" },
  { poNumber: "PO-2026-0389", sku: "CHM-CITRIC", qtyReceived: 500, receivedAt: "2026-11-02" },
  { poNumber: "PO-2026-0430", sku: "AGR-BAS-25", qtyReceived: 40, receivedAt: "2026-11-16" },
  { poNumber: "PO-2026-0430", sku: "AGR-TOOR", qtyReceived: 1000, receivedAt: "2026-11-16" },
  { poNumber: "PO-2026-0430", sku: "AGR-TUR-PWD", qtyReceived: 200, receivedAt: "2026-11-16" },
  // EC-6: only 60 of 100 racks delivered so far
  { poNumber: "PO-2026-0399", sku: "STL-RACK-6T", qtyReceived: 60, receivedAt: "2026-11-10" },
];

export interface InvoiceHistorySeed {
  vendor: string;
  poNumber: string;
  invoiceNumber: string;
  invoiceDate: string;
  subtotal: number;
  tax: number;
  total: number;
  status: "approved";
}

/** Invoices processed before the demo starts. */
export const INVOICE_HISTORY: InvoiceHistorySeed[] = [
  // EC-2: the original that the resubmission duplicates
  { vendor: "acme", poNumber: "PO-2026-0398", invoiceNumber: "ACM/2026/0542", invoiceDate: "2026-10-28", subtotal: 60000, tax: 10800, total: 70800, status: "approved" },
  // EC-1: two earlier invoices on the same ₹5,00,000 PO (32 of 40 trips billed)
  { vendor: "coastal", poNumber: "PO-2026-0377", invoiceNumber: "CCL/INV/1123", invoiceDate: "2026-10-15", subtotal: 200000, tax: 24000, total: 224000, status: "approved" },
  { vendor: "coastal", poNumber: "PO-2026-0377", invoiceNumber: "CCL/INV/1188", invoiceDate: "2026-11-02", subtotal: 200000, tax: 24000, total: 224000, status: "approved" },
  // Background
  { vendor: "horizon", poNumber: "PO-2026-0301", invoiceNumber: "HZN/0911", invoiceDate: "2026-09-05", subtotal: 140000, tax: 25200, total: 165200, status: "approved" },
];

export const poTotal = (po: PoSeed) => po.lines.reduce((s, l) => s + l.qty * l.unitPrice, 0);
