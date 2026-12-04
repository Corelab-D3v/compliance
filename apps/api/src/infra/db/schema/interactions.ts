import {
	date,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";

// Mesmo vocabulário do assistente (apps/assistant) e do gabarito
export const answerAction = pgEnum("answer_action", [
	"responder",
	"abster_e_encaminhar",
	"manter_fontes",
	// Cumprimento/agradecimento: texto pronto do assistente, sem fonte e sem encaminhamento
	"conversar",
]);

export type InteractionSource = {
	document: string;
	version: string;
	item: string;
	excerpt: string;
};

/** Registro de cada resposta do assistente, com a fonte usada (auditoria e métricas). */
export const interactions = pgTable(
	"interactions",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		question: text("question").notNull(),
		referenceDate: date("reference_date").notNull(),
		action: answerAction("action").notNull(),
		answer: text("answer").notNull(),
		sources: jsonb("sources").$type<InteractionSource[]>().notNull(),
		reason: varchar("reason", { length: 50 }).notNull(),
		promptVersion: varchar("prompt_version", { length: 50 }).notNull(),
		model: varchar("model", { length: 120 }),
		latencyMs: integer("latency_ms").notNull(),
		/** IP de quem perguntou (repassado pelo assistente), para regras de incidente. */
		clientIp: varchar("client_ip", { length: 45 }),
		/** Conversa (gerada pelo assistente) e pergunta completa usada na busca, quando houve reescrita. */
		conversationId: uuid("conversation_id"),
		rewrittenQuestion: text("rewritten_question"),
		/** Mensagem que a pessoa citou ao perguntar (mesma conversa, conferida pelo assistente). Sem FK: a gravação é assíncrona. */
		replyToInteractionId: uuid("reply_to_interaction_id"),
		/** Qual balão da troca citada: a resposta da Lina, a pergunta ou a resposta da equipe. */
		replyToKind: varchar("reply_to_kind", { length: 10 }).$type<
			"lina" | "pergunta" | "equipe"
		>(),
		/** uid do Firebase de quem perguntou logado (nunca o e-mail); null = anônimo. */
		userId: varchar("user_id", { length: 128 }),
		createdAt: timestamp("created_at").notNull().defaultNow(),
	},
	(t) => [
		index("interactions_conversation_idx").on(t.conversationId, t.createdAt),
		index("interactions_user_idx").on(t.userId, t.createdAt),
		// Métricas e lista por período (GET /interaction/metrics, /interaction)
		index("interactions_created_idx").on(t.createdAt),
	],
);

export type Interaction = typeof interactions.$inferSelect;
export type NewInteraction = typeof interactions.$inferInsert;
