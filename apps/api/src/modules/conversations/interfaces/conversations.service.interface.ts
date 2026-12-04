import type { Interaction } from "@/infra/db/schema/index.js";
import type { ConversationRow } from "@/modules/conversations/interfaces/conversations.repository.interface.js";
import type {
	ContextTurn,
	ListConversationsQuery,
	TeamReply,
} from "@/modules/conversations/schemas/index.js";

export interface IConversationsService {
	/** `userId`: só as conversas e trocas dessa pessoa (rotas /me). */
	list(
		query: ListConversationsQuery,
		userId?: string,
	): Promise<{
		data: ConversationRow[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	getById(
		id: string,
		userId?: string,
	): Promise<{
		id: string;
		startedAt: Date;
		lastAt: Date;
		turns: Interaction[];
		teamReplies: TeamReply[];
	}>;
	/** Encaminhamentos da conversa alterados desde `since` (todos sem ele) e quantos seguem abertos. */
	teamReplies(
		id: string,
		since?: Date,
		userId?: string,
	): Promise<{ checkedAt: Date; waiting: number; data: TeamReply[] }>;
	/**
	 * Nunca lança NotFound: sem IP ou sem trocas recentes desse IP → `{ turns: [] }`.
	 * `replyTo`: a troca citada volta em `quoted` só se for desta conversa e do mesmo IP.
	 */
	context(
		id: string,
		clientIp: string | undefined,
		replyTo?: string,
	): Promise<{ turns: ContextTurn[]; quoted?: ContextTurn }>;
}
