CREATE TABLE "memory_consents" (
	"user_id" varchar(128) PRIMARY KEY NOT NULL,
	"enabled_at" timestamp DEFAULT now() NOT NULL
);
