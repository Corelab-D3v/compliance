import { NotFoundError } from "@/core/errors/index.js";
import type {
	ContextTurnRow,
	HandoffRow,
	IConversationsRepository,
} from "@/modules/conversations/interfaces/conversations.repository.interface.js";
import type { IConversationsService } from "@/modules/conversations/interfaces/conversations.service.interface.js";
import type {
	ContextTurn,
	ListConversationsQuery,
	TeamReply,
} from "@/modules/conversations/schemas/index.js";

// Janela do contexto que o assistente usa para reescrever a pergunta de continuação
const CONTEXT_TURNS = 3;
const CONTEXT_MINUTES = 30;
const CONTEXT_ANSWER_CHARS = 500;

const toTeamReply = (h: HandoffRow): TeamReply => {
	// Reaberto depois de resolvido volta a "aguardando": a resolução antiga não vale mais
	const done = h.status === "resolved";
	return {
		type: "equipe",
		interactionId: h.interactionId,
		status: done ? "respondida" : "aguardando_equipe",
		text: done ? h.resolution : null,
		decision: done ? h.decision : null,
		resolvedAt: done ? h.resolvedAt : null,
		updatedAt: h.updatedAt,
	};
};

const toContextTurn = ({
	teamReply,
	teamDecision,
	teamResolvedAt,
	...t
}: ContextTurnRow): ContextTurn => ({
	...t,
	answer: t.answer.slice(0, CONTEXT_ANSWER_CHARS),
	...(teamReply && { teamReply: teamReply.slice(0, CONTEXT_ANSWER_CHARS) }),
	// Decisão só com a resposta final da equipe (reaberto não tem)
	...(teamReply &&
		teamDecision && {
			teamDecision,
			...(teamResolvedAt && { teamResolvedAt }),
		}),
});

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
		const [turns, handoffs] = await Promise.all([
			this.repo.getTurns(id, userId),
			this.repo.handoffsOf(id, userId),
		]);
		if (!turns.length) throw new NotFoundError("Conversation", id);
		const shown = new Set(turns.map((t) => t.id));
		return {
			id,
			startedAt: turns[0].createdAt,
			lastAt: turns[turns.length - 1].createdAt,
			turns,
			teamReplies: handoffs
				.filter((h) => shown.has(h.interactionId))
				.map(toTeamReply),
		};
	}

	async teamReplies(id: string, since?: Date, userId?: string) {
		// Antes da consulta: o que mudar durante ela volta na próxima (since inclusivo)
		const checkedAt = new Date();
		const handoffs = await this.repo.handoffsOf(id, userId);
		return {
			checkedAt,
			waiting: handoffs.filter((h) => h.status !== "resolved").length,
			data: handoffs
				.filter((h) => !since || h.updatedAt >= since)
				.map(toTeamReply),
		};
	}

	async context(id: string, clientIp: string | undefined, replyTo?: string) {
		// Sem saber quem pergunta não dá para amarrar o contexto a ela: pergunta tratada sozinha
		if (!clientIp) return { turns: [], files: [] };
		const [turns, quoted, files] = await Promise.all([
			this.repo.recentContext(id, clientIp, {
				limit: CONTEXT_TURNS,
				minutes: CONTEXT_MINUTES,
			}),
			replyTo ? this.repo.quotedTurn(id, clientIp, replyTo) : null,
			this.repo.contextFiles(id, clientIp),
		]);
		return {
			turns: turns.map(toContextTurn),
			...(quoted && { quoted: toContextTurn(quoted) }),
			files: files.map(({ filename, extraction }) => ({
				filename,
				...(extraction ?? {
					status: "indisponivel" as const,
					data: null,
				}),
			})),
		};
	}
}
