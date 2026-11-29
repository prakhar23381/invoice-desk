ALTER TABLE "runs" ALTER COLUMN "file_hash" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "review_actions" ADD COLUMN "from_decision" "decision";--> statement-breakpoint
ALTER TABLE "review_actions" ADD COLUMN "to_decision" "decision" NOT NULL;--> statement-breakpoint
ALTER TABLE "rule_results" ADD COLUMN "stage" "stage";--> statement-breakpoint
ALTER TABLE "rule_results" ADD COLUMN "action" text DEFAULT 'none' NOT NULL;--> statement-breakpoint
ALTER TABLE "run_steps" ADD COLUMN "headline" text;--> statement-breakpoint
ALTER TABLE "run_steps" ADD COLUMN "rules" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "run_steps" ADD COLUMN "ai" jsonb;--> statement-breakpoint
ALTER TABLE "run_steps" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "sample_id" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "file_size" integer;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "allow_cached_extraction" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "final_decision" "decision";--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "route" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "vendor_id" uuid;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "vendor_name" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "po_id" uuid;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "po_number" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "po_match_method" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "po_candidates" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "invoice_number" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "invoice_date" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "invoice_total" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "currency" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "reviewer_question" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "vendor_email" jsonb;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "model" text;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "input_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "output_tokens" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "runs" ADD COLUMN "duration_ms" integer;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_vendor_id_vendors_id_fk" FOREIGN KEY ("vendor_id") REFERENCES "public"."vendors"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_po_id_purchase_orders_id_fk" FOREIGN KEY ("po_id") REFERENCES "public"."purchase_orders"("id") ON DELETE no action ON UPDATE no action;