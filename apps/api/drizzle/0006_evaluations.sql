CREATE TABLE "evaluations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"prompt_version" varchar(50) NOT NULL,
	"chat_model" varchar(120) NOT NULL,
	"embed_model" varchar(120) NOT NULL,
	"top_k" integer NOT NULL,
	"corpus_hash" varchar(64) NOT NULL,
	"summary" jsonb NOT NULL,
	"r2_key" varchar(255) NOT NULL
);
--> statement-breakpoint
CREATE INDEX "evaluations_created_at_idx" ON "evaluations" USING btree ("created_at");