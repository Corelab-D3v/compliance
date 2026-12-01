import {
	and,
	count,
	countDistinct,
	desc,
	eq,
	gt,
	isNotNull,
	ne,
	sql,
} from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { interactions } from "@/infra/db/schema/index.js";
import type {
	ConversationRow,
	IConversationsRepository,
} from "@/modules/conversations/interfaces/conversations.repository.interface.js";

const { conversationId, createdAt } = interactions;
// Uma conversa pode receber trocas sem fim (10/min por IP): o detalhe mostra só as mais recentes
const MAX_TURNS = 100;

export class ConversationsRepository implements IConversationsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async list({
		page,
		limit,
		userId,
	}: {
		page: number;
		limit: number;
		userId?: string;
	}) {
		// Com userId (rotas /me): só as trocas dessa pessoa, nunca as de outra na mesma conversa
		const where = and(
			isNotNull(conversationId),
			userId ? eq(interactions.userId, userId) : undefined,
		);
		const lastAt = sql`max(${createdAt})`.mapWith(createdAt);
		const [rows, [{ value: total }]] = await Promise.all([
			this.db
				.select({
					id: sql`${conversationId}`.mapWith(String),
					startedAt: sql`min(${createdAt})`.mapWith(createdAt),
					lastAt,
					turns: count(),
					// Pergunta e IP da primeira troca da conversa
					firstQuestion: sql<string>`(array_agg(${interactions.question} order by ${createdAt}))[1]`,
					clientIp: sql<
						string | null
					>`(array_agg(${interactions.clientIp} order by ${createdAt}))[1]`,
				})
				.from(interactions)
				.where(where)
				.groupBy(conversationId)
				// Desempate por id: página estável quando a última atividade empata
				.orderBy(desc(lastAt), conversationId)
				.limit(limit)
				.offset((page - 1) * limit),
			this.db
				.select({ value: countDistinct(conversationId) })
				.from(interactions)
				.where(userId ? eq(interactions.userId, userId) : undefined),
		]);
		return { rows: rows as ConversationRow[], total: Number(total) };
	}

	async getTurns(id: string, userId?: string) {
		const rows = await this.db
			.select()
			.from(interactions)
			.where(
				and(
					eq(conversationId, id),
					userId ? eq(interactions.userId, userId) : undefined,
				),
			)
			.orderBy(desc(createdAt))
			.limit(MAX_TURNS);
		return rows.reverse();
	}

	async recentContext(
		id: string,
		clientIp: string,
		{ limit, minutes }: { limit: number; minutes: number },
	) {
		const rows = await this.db
			.select({
				question: interactions.question,
				answer: interactions.answer,
				action: interactions.action,
			})
			.from(interactions)
			.where(
				and(
					eq(conversationId, id),
					// Só trocas do mesmo IP (nulo nunca casa) e sem tentativa de manipulação
					eq(interactions.clientIp, clientIp),
					ne(interactions.action, "manter_fontes"),
					gt(createdAt, sql`now() - make_interval(mins => ${minutes})`),
				),
			)
			.orderBy(desc(createdAt))
			.limit(limit);
		return rows.reverse();
	}
}
