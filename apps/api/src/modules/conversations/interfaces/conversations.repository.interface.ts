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
	/** `userId`: só as trocas dessa pessoa (rotas /me). */
	list(query: {
		page: number;
		limit: number;
		userId?: string;
	}): Promise<{ rows: ConversationRow[]; total: number }>;
	/** As 100 trocas mais recentes da conversa, em ordem cronológica. */
	getTurns(id: string, userId?: string): Promise<Interaction[]>;
	/**
	 * Últimas `limit` trocas dos últimos `minutes` minutos feitas pelo IP `clientIp`, sem as
	 * `manter_fontes`, da mais antiga para a mais nova.
	 */
	recentContext(
		id: string,
		clientIp: string,
		opts: { limit: number; minutes: number },
	): Promise<ContextTurn[]>;
}
