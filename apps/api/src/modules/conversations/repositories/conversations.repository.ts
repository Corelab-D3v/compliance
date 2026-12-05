import {
	and,
	asc,
	count,
	countDistinct,
	desc,
	eq,
	gt,
	isNotNull,
	notInArray,
	or,
	sql,
} from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import {
	attachments,
	handoffs,
	interactions,
} from "@/infra/db/schema/index.js";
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

	async handoffsOf(id: string, userId?: string) {
		// Sem resolvedBy: quem resolveu nunca sai para o visitante
		const rows = await this.db
			.select({
				interactionId: handoffs.interactionId,
				status: handoffs.status,
				resolution: handoffs.resolution,
				decision: handoffs.decision,
				resolvedAt: handoffs.resolvedAt,
				updatedAt: handoffs.updatedAt,
			})
			.from(handoffs)
			.innerJoin(interactions, eq(handoffs.interactionId, interactions.id))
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
		const rows = await this.contextTurns()
			.where(
				and(
					sameAsker(id, clientIp),
					// A troca é recente, ou a equipe respondeu há pouco (a resposta pode vir horas depois)
					or(
						gt(createdAt, sql`now() - make_interval(mins => ${minutes})`),
						gt(
							handoffs.resolvedAt,
							sql`now() - make_interval(mins => ${minutes})`,
						),
					),
				),
			)
			.orderBy(desc(createdAt))
			.limit(limit);
		return rows.reverse();
	}

	contextFiles(id: string, clientIp: string) {
		return this.db
			.select({
				filename: attachments.filename,
				extraction: attachments.extraction,
			})
			.from(attachments)
			.where(
				and(
					eq(attachments.conversationId, id),
					// Mesmo IP de quem pergunta, como as trocas: um id vazado não traz o arquivo de outra pessoa
					eq(attachments.uploadedIp, clientIp),
				),
			)
			.orderBy(asc(attachments.createdAt));
	}

	async quotedTurn(id: string, clientIp: string, interactionId: string) {
		const [row] = await this.contextTurns()
			.where(and(sameAsker(id, clientIp), eq(interactions.id, interactionId)))
			.limit(1);
		return row ?? null;
	}

	private contextTurns() {
		return this.db
			.select({
				question: interactions.question,
				answer: interactions.answer,
				action: interactions.action,
				// Só a resposta final da equipe; aberto (ou reaberto) não tem texto
				teamReply: sql<
					string | null
				>`case when ${handoffs.status} = 'resolved' then ${handoffs.resolution} end`,
				// Reabrir limpa a decisão e o resolved_at (handoffs.repository)
				teamDecision: handoffs.decision,
				teamResolvedAt: handoffs.resolvedAt,
			})
			.from(interactions)
			.leftJoin(handoffs, eq(handoffs.interactionId, interactions.id))
			.$dynamic();
	}
}

/**
 * Trocas desta conversa feitas pelo mesmo IP (nulo nunca casa), sem tentativa de manipulação e sem
 * conversa social ("oi" não é contexto: a pergunta seguinte continua sozinha, sem reescrita).
 */
const sameAsker = (id: string, clientIp: string) =>
	and(
		eq(conversationId, id),
		eq(interactions.clientIp, clientIp),
		notInArray(interactions.action, ["manter_fontes", "conversar"]),
	);
