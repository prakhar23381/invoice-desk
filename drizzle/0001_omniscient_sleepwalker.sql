ALTER TABLE "invoices" ADD COLUMN "po_reference" text;--> statement-breakpoint
ALTER TABLE "po_lines" ADD COLUMN "hsn" text;--> statement-breakpoint
ALTER TABLE "po_lines" ADD COLUMN "unit" text DEFAULT 'pcs' NOT NULL;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "address" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "email" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "phone" text;--> statement-breakpoint
ALTER TABLE "vendors" ADD COLUMN "bank_name" text;