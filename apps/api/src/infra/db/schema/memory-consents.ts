import { pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

/**
 * Quem ligou "Lembrar das minhas conversas" em Minha conta. Sem linha = desligado (padrão).
 * As memórias em si ficam no Qdrant do assistente, numa coleção separada da do corpus.
 */
export const memoryConsents = pgTable("memory_consents", {
	userId: varchar("user_id", { length: 128 }).primaryKey(),
	enabledAt: timestamp("enabled_at").notNull().defaultNow(),
});
