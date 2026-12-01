ALTER TABLE "attachments" ADD COLUMN "uploaded_by" varchar(128);--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "uploaded_by" varchar(128);--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "updated_by" varchar(128);--> statement-breakpoint
ALTER TABLE "handoffs" ADD COLUMN "resolved_by" varchar(128);--> statement-breakpoint
ALTER TABLE "incidents" ADD COLUMN "updated_by" varchar(128);--> statement-breakpoint
ALTER TABLE "interactions" ADD COLUMN "user_id" varchar(128);--> statement-breakpoint
CREATE INDEX "interactions_user_idx" ON "interactions" USING btree ("user_id","created_at");