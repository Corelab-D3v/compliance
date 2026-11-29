CREATE TYPE "public"."incident_rule" AS ENUM('varredura', 'forca_bruta', 'abuso', 'ataque_assistente', 'upload_suspeito');--> statement-breakpoint
CREATE TYPE "public"."incident_status" AS ENUM('open', 'acknowledged', 'resolved');--> statement-breakpoint
CREATE TABLE "incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"rule" "incident_rule" NOT NULL,
	"ip" varchar(45) NOT NULL,
	"event_count" integer NOT NULL,
	"window_start" timestamp NOT NULL,
	"window_end" timestamp NOT NULL,
	"sample" jsonb NOT NULL,
	"summary" text NOT NULL,
	"where_to_look" text NOT NULL,
	"immediate_action" text NOT NULL,
	"ai_generated" boolean DEFAULT false NOT NULL,
	"status" "incident_status" DEFAULT 'open' NOT NULL,
	"emailed_at" timestamp
);
--> statement-breakpoint
CREATE INDEX "incidents_rule_ip_created_at_idx" ON "incidents" USING btree ("rule","ip","created_at");