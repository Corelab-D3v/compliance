import { NotFoundError } from "@/core/errors/index.js";
import type { IConversationsRepository } from "@/modules/conversations/interfaces/conversations.repository.interface.js";
import type { IConversationsService } from "@/modules/conversations/interfaces/conversations.service.interface.js";
import type { ListConversationsQuery } from "@/modules/conversations/schemas/index.js";

// Janela do contexto que o assistente usa para reescrever a pergunta de continuação
const CONTEXT_TURNS = 3;
const CONTEXT_MINUTES = 30;
const CONTEXT_ANSWER_CHARS = 500;

export class ConversationsService implements IConversationsService {
	private repo: IConversationsRepository;
	constructor({
		conversationsRepository,
	}: {
		conversationsRepository: IConversationsRepository;
	}) {
		this.repo = conversationsRepository;
	}

	async list(query: ListConversationsQuery, userId?: string) {
		const { page, limit } = query;
		const { rows, total } = await this.repo.list({ page, limit, userId });
		return {
			data: rows,
			meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
		};
	}

	async getById(id: string, userId?: string) {
		const turns = await this.repo.getTurns(id, userId);
		if (!turns.length) throw new NotFoundError("Conversation", id);
		return {
			id,
			startedAt: turns[0].createdAt,
			lastAt: turns[turns.length - 1].createdAt,
			turns,
		};
	}

	async context(id: string, clientIp: string | undefined) {
		// Sem saber quem pergunta não dá para amarrar o contexto a ela: pergunta tratada sozinha
		if (!clientIp) return { turns: [] };
		const turns = await this.repo.recentContext(id, clientIp, {
			limit: CONTEXT_TURNS,
			minutes: CONTEXT_MINUTES,
		});
		return {
			turns: turns.map((t) => ({
				...t,
				answer: t.answer.slice(0, CONTEXT_ANSWER_CHARS),
			})),
		};
	}
}
