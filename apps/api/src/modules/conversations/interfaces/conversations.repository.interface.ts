import type { Interaction } from "@/infra/db/schema/index.js";
import type { ContextTurn } from "@/modules/conversations/schemas/index.js";

export type ConversationRow = {
	id: string;
	startedAt: Date;
	lastAt: Date;
	turns: number;
	firstQuestion: string;
	clientIp: string | null;
};

export interface IConversationsRepository {
	/** Uma consulta agregada por conversa, mais recente primeiro; ignora trocas sem conversa. */
	list(query: {
		page: number;
		limit: number;
	}): Promise<{ rows: ConversationRow[]; total: number }>;
	/** Trocas da conversa em ordem cronológica. */
	getTurns(id: string): Promise<Interaction[]>;
	/** Últimas `limit` trocas dos últimos `minutes` minutos, da mais antiga para a mais nova. */
	recentContext(
		id: string,
		opts: { limit: number; minutes: number },
	): Promise<ContextTurn[]>;
}
