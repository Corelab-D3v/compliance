CREATE TYPE "public"."faq_draft_status" AS ENUM('rascunho', 'aprovado', 'descartado');--> statement-breakpoint
CREATE TABLE "faq_drafts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"handoff_id" uuid,
	"question" text NOT NULL,
	"answer" text NOT NULL,
	"status" "faq_draft_status" DEFAULT 'rascunho' NOT NULL,
	"item" varchar(20),
	"document_id" uuid,
	"created_by" varchar(128) NOT NULL,
	"updated_by" varchar(128) NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "faq_drafts" ADD CONSTRAINT "faq_drafts_handoff_id_handoffs_id_fk" FOREIGN KEY ("handoff_id") REFERENCES "public"."handoffs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faq_drafts" ADD CONSTRAINT "faq_drafts_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "faq_drafts_status_idx" ON "faq_drafts" USING btree ("status","created_at");