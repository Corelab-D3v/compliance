CREATE TYPE "public"."handoff_decision" AS ENUM('aprovado', 'complementacao', 'recusado');--> statement-breakpoint
CREATE TYPE "public"."handoff_kind" AS ENUM('dossie_completo', 'divergencia', 'alerta_arquivo', 'depende_documento', 'sem_regra');--> statement-breakpoint
ALTER TABLE "handoffs" ADD COLUMN "kind" "handoff_kind" DEFAULT 'sem_regra' NOT NULL;--> statement-breakpoint
ALTER TABLE "handoffs" ADD COLUMN "decision" "handoff_decision";