ALTER TABLE "interactions" ADD COLUMN "conversation_id" uuid;--> statement-breakpoint
ALTER TABLE "interactions" ADD COLUMN "rewritten_question" text;--> statement-breakpoint
CREATE INDEX "interactions_conversation_idx" ON "interactions" USING btree ("conversation_id","created_at");