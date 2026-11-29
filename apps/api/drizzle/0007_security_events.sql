CREATE TYPE "public"."security_event_type" AS ENUM('not_found', 'bad_key', 'rate_limited', 'manipulation', 'upload_rejected');--> statement-breakpoint
CREATE TABLE "security_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"ip" varchar(45) NOT NULL,
	"type" "security_event_type" NOT NULL,
	"method" varchar(10),
	"path" varchar(200),
	"status" integer
);
--> statement-breakpoint
CREATE INDEX "security_events_ip_type_created_at_idx" ON "security_events" USING btree ("ip","type","created_at");