ALTER TABLE "interactions" ADD COLUMN "reply_to_interaction_id" uuid;--> statement-breakpoint
ALTER TABLE "interactions" ADD COLUMN "reply_to_kind" varchar(10);