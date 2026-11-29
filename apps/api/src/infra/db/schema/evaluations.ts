import {
	index,
	integer,
	jsonb,
	pgTable,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";

/** Uma rodada do `npm run eval` do assistente: resumo aqui, relatório completo (JSON) no R2. */
export const evaluations = pgTable(
	"evaluations",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		promptVersion: varchar("prompt_version", { length: 50 }).notNull(),
		chatModel: varchar("chat_model", { length: 120 }).notNull(),
		embedModel: varchar("embed_model", { length: 120 }).notNull(),
		topK: integer("top_k").notNull(),
		corpusHash: varchar("corpus_hash", { length: 64 }).notNull(),
		summary: jsonb("summary").notNull(),
		r2Key: varchar("r2_key", { length: 255 }).notNull(),
	},
	(t) => [index("evaluations_created_at_idx").on(t.createdAt)],
);

export type EvaluationRow = typeof evaluations.$inferSelect;
export type NewEvaluationRow = typeof evaluations.$inferInsert;
