CREATE TYPE "public"."document_format" AS ENUM('md', 'pdf');--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"filename" varchar(255) NOT NULL,
	"title" varchar(255) NOT NULL,
	"version" varchar(20) NOT NULL,
	"valid_from" date NOT NULL,
	"valid_to" date,
	"format" "document_format" NOT NULL,
	"text" text NOT NULL,
	"sha256" char(64) NOT NULL,
	"size_bytes" integer NOT NULL,
	"r2_key" varchar(255) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"uploaded_ip" varchar(45),
	"created_at" timestamp DEFAULT now() NOT NULL,
	"deactivated_at" timestamp,
	CONSTRAINT "documents_title_version_unique" UNIQUE("title","version")
);
--> statement-breakpoint
CREATE INDEX "documents_title_active_idx" ON "documents" USING btree ("title","active");