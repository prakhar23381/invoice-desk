import {
  boolean,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

// ---------- enums ----------

export const decisionEnum = pgEnum("decision", ["approve", "hold", "reject"]);
export const runStatusEnum = pgEnum("run_status", ["queued", "running", "done", "failed"]);
export const stepStatusEnum = pgEnum("step_status", ["pending", "running", "done", "warn", "failed", "skipped"]);
export const ruleResultEnum = pgEnum("rule_result", ["pass", "warn", "fail"]);
export const poStatusEnum = pgEnum("po_status", ["open", "closed"]);
export const invoiceStatusEnum = pgEnum("invoice_status", ["approved", "held", "rejected", "overridden"]);
export const stageEnum = pgEnum("stage", [
  "intake",
  "read_pdf",
  "extract",
  "self_check",
  "vendor_match",
  "po_match",
  "decide",
  "explain",
  "output",
]);

const money = (name: string) => numeric(name, { precision: 14, scale: 2 });
const createdAt = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

// ---------- reference data ----------

export const vendors = pgTable("vendors", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  aliases: text("aliases").array().notNull().default([]),
  taxId: text("tax_id"),
  address: text("address"),
  email: text("email"),
  phone: text("phone"),
  bankName: text("bank_name"),
  bankAccount: text("bank_account"),
  bankIfsc: text("bank_ifsc"),
  paymentTermsDays: integer("payment_terms_days").notNull().default(30),
  active: boolean("active").notNull().default(true),
  createdAt: createdAt(),
});

export const purchaseOrders = pgTable("purchase_orders", {
  id: uuid("id").primaryKey().defaultRandom(),
  poNumber: text("po_number").notNull().unique(),
  vendorId: uuid("vendor_id").notNull().references(() => vendors.id),
  currency: text("currency").notNull().default("INR"),
  total: money("total").notNull(),
  status: poStatusEnum("status").notNull().default("open"),
  issuedAt: timestamp("issued_at", { withTimezone: true }).notNull(),
  createdAt: createdAt(),
});

export const poLines = pgTable("po_lines", {
  id: uuid("id").primaryKey().defaultRandom(),
  poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  lineNo: integer("line_no").notNull(),
  sku: text("sku"),
  hsn: text("hsn"),
  description: text("description").notNull(),
  qty: numeric("qty", { precision: 12, scale: 3 }).notNull(),
  unit: text("unit").notNull().default("pcs"),
  unitPrice: money("unit_price").notNull(),
  taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull().default("18"),
});

export const goodsReceipts = pgTable("goods_receipts", {
  id: uuid("id").primaryKey().defaultRandom(),
  poId: uuid("po_id").notNull().references(() => purchaseOrders.id, { onDelete: "cascade" }),
  poLineId: uuid("po_line_id").notNull().references(() => poLines.id, { onDelete: "cascade" }),
  qtyReceived: numeric("qty_received", { precision: 12, scale: 3 }).notNull(),
  receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
});

// ---------- runs ----------

export const runs = pgTable("runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  source: text("source").notNull().default("upload"), // upload | sample
  fileName: text("file_name").notNull(),
  fileUrl: text("file_url"),
  fileHash: text("file_hash").notNull(),
  status: runStatusEnum("status").notNull().default("queued"),
  decision: decisionEnum("decision"),
  decisionReasons: text("decision_reasons").array().notNull().default([]),
  summary: text("summary"),
  vendorEmailDraft: text("vendor_email_draft"),
  error: text("error"),
  usedCachedExtraction: boolean("used_cached_extraction").notNull().default(false),
  costUsd: numeric("cost_usd", { precision: 10, scale: 5 }),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
  createdAt: createdAt(),
});

export const runSteps = pgTable("run_steps", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  stage: stageEnum("stage").notNull(),
  position: integer("position").notNull(),
  status: stepStatusEnum("status").notNull().default("pending"),
  inputJson: jsonb("input_json"),
  outputJson: jsonb("output_json"),
  warnings: text("warnings").array().notNull().default([]),
  startedAt: timestamp("started_at", { withTimezone: true }),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
});

export const invoices = pgTable("invoices", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").references(() => runs.id, { onDelete: "set null" }), // null for seeded history
  vendorId: uuid("vendor_id").references(() => vendors.id),
  poId: uuid("po_id").references(() => purchaseOrders.id),
  /** PO reference exactly as printed on the invoice. */
  poReference: text("po_reference"),
  invoiceNumber: text("invoice_number"),
  invoiceNumberNorm: text("invoice_number_norm"),
  invoiceDate: timestamp("invoice_date", { withTimezone: true }),
  dueDate: timestamp("due_date", { withTimezone: true }),
  currency: text("currency").notNull().default("INR"),
  subtotal: money("subtotal"),
  tax: money("tax"),
  total: money("total"),
  fileHash: text("file_hash"),
  extractedJson: jsonb("extracted_json"),
  status: invoiceStatusEnum("status"),
  createdAt: createdAt(),
});

export const ruleResults = pgTable("rule_results", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  code: text("code").notNull(),
  result: ruleResultEnum("result").notNull(),
  message: text("message").notNull(),
  evidenceJson: jsonb("evidence_json"),
});

export const reviewActions = pgTable("review_actions", {
  id: uuid("id").primaryKey().defaultRandom(),
  runId: uuid("run_id").notNull().references(() => runs.id, { onDelete: "cascade" }),
  reviewer: text("reviewer").notNull().default("AP reviewer"),
  action: text("action").notNull(), // approve | reject | relink_po
  poId: uuid("po_id").references(() => purchaseOrders.id),
  note: text("note").notNull(),
  createdAt: createdAt(),
});

// ---------- settings & cache ----------

export const settings = pgTable("settings", {
  key: text("key").primaryKey(),
  value: jsonb("value").notNull(),
});

/** Extraction results keyed by file hash — used only by the demo-safety switch. */
export const extractionCache = pgTable("extraction_cache", {
  fileHash: text("file_hash").primaryKey(),
  extractedJson: jsonb("extracted_json").notNull(),
  createdAt: createdAt(),
});
