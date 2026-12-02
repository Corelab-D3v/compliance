CREATE TABLE "assistant_settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"ensemble" boolean NOT NULL,
	"graph_rag" boolean NOT NULL,
	"model" varchar(200) NOT NULL,
	"members" text[] NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	"updated_by" varchar(128) NOT NULL,
	CONSTRAINT "assistant_settings_single_row" CHECK ("assistant_settings"."id" = 1)
);
