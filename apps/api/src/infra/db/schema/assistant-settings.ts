import { sql } from "drizzle-orm";
import {
	boolean,
	check,
	pgTable,
	smallint,
	text,
	timestamp,
	varchar,
} from "drizzle-orm/pg-core";

/**
 * Configuração do assistente escolhida no painel (linha única, id = 1). Sem linha, o assistente
 * segue as envs dele: a migration não semeia nada para o deploy não trocar o modo de produção.
 * Ids da allowlist do assistente (`GET /models`), ex.: `nvidia:nvidia/nemotron-3-ultra-550b-a55b`.
 */
export const assistantSettings = pgTable(
	"assistant_settings",
	{
		id: smallint("id").primaryKey().default(1),
		ensemble: boolean("ensemble").notNull(),
		graphRag: boolean("graph_rag").notNull(),
		/** Modelo único (ensemble desligado). */
		model: varchar("model", { length: 200 }).notNull(),
		/** Membros do ensemble (2 ou 3), guardados mesmo com ele desligado. */
		members: text("members").array().notNull(),
		updatedAt: timestamp("updated_at").notNull().defaultNow(),
		/** uid do admin que mudou por último (auditoria interna; nunca sai em rota pública). */
		updatedBy: varchar("updated_by", { length: 128 }).notNull(),
	},
	(t) => [check("assistant_settings_single_row", sql`${t.id} = 1`)],
);

export type AssistantSettingsRow = typeof assistantSettings.$inferSelect;
