import { boolean, pgTable, timestamp, varchar } from "drizzle-orm/pg-core";

/**
 * Escolha de "Lembrar das minhas conversas" em Minha conta. Sem linha = ligado (padrão); quem desliga fica com enabled false.
 * As memórias em si ficam no Qdrant do assistente, numa coleção separada da do corpus.
 */
export const memoryConsents = pgTable("memory_consents", {
	userId: varchar("user_id", { length: 128 }).primaryKey(),
	enabled: boolean("enabled").notNull().default(true),
	/** Última mudança da escolha. */
	enabledAt: timestamp("enabled_at").notNull().defaultNow(),
});
