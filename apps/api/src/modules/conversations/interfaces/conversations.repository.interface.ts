import type {
	AttachmentExtraction,
	Handoff,
	Interaction,
} from "@/infra/db/schema/index.js";
import type { ContextTurn } from "@/modules/conversations/schemas/index.js";

export type ContextTurnRow = Omit<
	ContextTurn,
	"teamReply" | "teamDecision" | "teamResolvedAt"
> & {
	teamReply: string | null;
	teamDecision: Handoff["decision"];
	teamResolvedAt: Date | null;
};
export type HandoffRow = Pick<
	Handoff,
	| "interactionId"
	| "status"
	| "resolution"
	| "decision"
	| "resolvedAt"
	| "updatedAt"
>;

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
	): Promise<ContextTurnRow[]>;
	/**
	 * A troca `interactionId` se for da conversa `id`, do IP `clientIp` e não for `manter_fontes`;
	 * sem janela de tempo (a pessoa pode citar uma mensagem antiga). Senão, null.
	 */
	quotedTurn(
		id: string,
		clientIp: string,
		interactionId: string,
	): Promise<ContextTurnRow | null>;
	/** Arquivos que o IP `clientIp` enviou na conversa, com o que foi lido; mais antigos primeiro. */
	contextFiles(
		id: string,
		clientIp: string,
	): Promise<{ filename: string; extraction: AttachmentExtraction | null }[]>;
	/** Encaminhamentos das 100 trocas mais recentes (só as de `userId`, se vier), em ordem cronológica. */
	handoffsOf(id: string, userId?: string): Promise<HandoffRow[]>;
}
