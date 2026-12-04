import {
	index,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
import { documents } from "./documents.js";
import { handoffs } from "./handoffs.js";

export const faqDraftStatus = pgEnum("faq_draft_status", [
	"rascunho",
	"aprovado",
	"descartado",
]);

/** Item proposto ao FAQ a partir de uma resposta da equipe. Só entra na base oficial ao ser aprovado. */
export const faqDrafts = pgTable(
	"faq_drafts",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		/** Encaminhamento de origem; o rascunho fica se ele for apagado. */
		handoffId: uuid("handoff_id").references(() => handoffs.id, {
			onDelete: "set null",
		}),
		question: text("question").notNull(),
		answer: text("answer").notNull(),
		status: faqDraftStatus("status").notNull().default("rascunho"),
		/** Número do item na versão do FAQ em que entrou (ex.: "4.10"). */
		item: varchar("item", { length: 20 }),
		documentId: uuid("document_id").references(() => documents.id),
		/** uid de quem propôs e de quem mexeu por último (auditoria interna). */
		createdBy: varchar("created_by", { length: 128 }).notNull(),
		updatedBy: varchar("updated_by", { length: 128 }).notNull(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		updatedAt: timestamp("updated_at").notNull().defaultNow(),
	},
	(t) => [index("faq_drafts_status_idx").on(t.status, t.createdAt)],
);

export type FaqDraftRow = typeof faqDrafts.$inferSelect;
