import type { Interaction } from "@/infra/db/schema/index.js";
import type { ConversationRow } from "@/modules/conversations/interfaces/conversations.repository.interface.js";
import type {
	ContextTurn,
	ListConversationsQuery,
} from "@/modules/conversations/schemas/index.js";

export interface IConversationsService {
	list(query: ListConversationsQuery): Promise<{
		data: ConversationRow[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	getById(id: string): Promise<{
		id: string;
		startedAt: Date;
		lastAt: Date;
		turns: Interaction[];
	}>;
	/** Nunca lança NotFound: sem IP ou sem trocas recentes desse IP → `{ turns: [] }`. */
	context(
		id: string,
		clientIp: string | undefined,
	): Promise<{ turns: ContextTurn[] }>;
}
