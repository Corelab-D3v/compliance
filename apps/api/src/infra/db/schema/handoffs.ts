import {
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
import { interactions } from "./interactions.js";

export const handoffStatus = pgEnum("handoff_status", [
	"pending",
	"in_progress",
	"resolved",
]);

/** Por que a Lina encaminhou (decidido no assistente; antigos e desconhecidos = sem_regra). */
export const handoffKind = pgEnum("handoff_kind", [
	"dossie_completo",
	"divergencia",
	"alerta_arquivo",
	"depende_documento",
	"sem_regra",
]);

/** Decisão de cadastro que a equipe registrou ao resolver (autor = resolvedBy). */
export const handoffDecision = pgEnum("handoff_decision", [
	"aprovado",
	"complementacao",
	"recusado",
]);

/** Dúvida que o assistente não respondeu e foi para a fila da pessoa de compliance. */
export const handoffs = pgTable("handoffs", {
	id: uuid("id").primaryKey().defaultRandom(),
	interactionId: uuid("interaction_id")
		.notNull()
		.unique()
		.references(() => interactions.id, { onDelete: "cascade" }),
	status: handoffStatus("status").notNull().default("pending"),
	kind: handoffKind("kind").notNull().default("sem_regra"),
	resolution: text("resolution"),
	/** Só com status resolved; reabrir limpa. */
	decision: handoffDecision("decision"),
	resolvedAt: timestamp("resolved_at"),
	/** uid do admin que resolveu (auditoria interna; não sai nas rotas públicas). */
	resolvedBy: varchar("resolved_by", { length: 128 }),
	createdAt: timestamp("created_at").notNull().defaultNow(),
	updatedAt: timestamp("updated_at").notNull().defaultNow(),
});

export type Handoff = typeof handoffs.$inferSelect;
