import { sql } from "drizzle-orm";
import {
	char,
	check,
	index,
	integer,
	jsonb,
	pgTable,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
// Só tipo (apagado na compilação): o drizzle-kit não precisa resolver o caminho
import type { AttachmentExtraction } from "../../../modules/attachments/schemas/index.js";
import { handoffs } from "./handoffs.js";

export type { AttachmentExtraction };

/**
 * Imagem ou PDF no R2. Pertence a um encaminhamento (anexado pela pessoa de compliance) ou a uma
 * conversa (enviado pelo visitante, apagado quando a conversa termina): exatamente um dos dois.
 */
export const attachments = pgTable(
	"attachments",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		handoffId: uuid("handoff_id").references(() => handoffs.id, {
			onDelete: "cascade",
		}),
		conversationId: uuid("conversation_id"),
		filename: varchar("filename", { length: 255 }).notNull(),
		mime: varchar("mime", { length: 100 }).notNull(),
		sizeBytes: integer("size_bytes").notNull(),
		sha256: char("sha256", { length: 64 }).notNull(),
		r2Key: varchar("r2_key", { length: 255 }).notNull(),
		uploadedIp: varchar("uploaded_ip", { length: 45 }),
		/** uid do admin que anexou ao encaminhamento; null nos arquivos do visitante. */
		uploadedBy: varchar("uploaded_by", { length: 128 }),
		/**
		 * O que a Lina leu do arquivo do visitante (assistente, Claude): situação e campos, validados por
		 * `AttachmentExtractionSchema`. null nos anexos da equipe. Sai junto com a linha (mesma regra de exclusão).
		 */
		extraction: jsonb("extraction").$type<AttachmentExtraction>(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
	},
	(t) => [
		index("attachments_handoff_id_idx").on(t.handoffId),
		index("attachments_conversation_id_idx").on(t.conversationId),
		check(
			"attachments_one_owner",
			sql`num_nonnulls(${t.handoffId}, ${t.conversationId}) = 1`,
		),
	],
);

export type AttachmentRow = typeof attachments.$inferSelect;
export type NewAttachmentRow = typeof attachments.$inferInsert;

/** Conversas que o visitante encerrou: não aceitam mais arquivo e os que tinham são apagados. */
export const endedConversations = pgTable("ended_conversations", {
	conversationId: uuid("conversation_id").primaryKey(),
	endedAt: timestamp("ended_at").notNull().defaultNow(),
});
