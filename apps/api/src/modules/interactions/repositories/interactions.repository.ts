import { and, count, desc, eq, gte, lt, ne, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { handoffs, interactions } from "@/infra/db/schema/index.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	MetricsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";
import { matchTerms } from "@/shared/search.js";

// shortcut: São Paulo fixo em -03:00 (sem horário de verão desde 2019); usar AT TIME ZONE se voltar
const SP_OFFSET = "-03:00";
// created_at é timestamp sem fuso, gravado em UTC: a data local é ele menos 3 horas
const localTs = sql`(${interactions.createdAt} - interval '3 hours')`;
const notSocial = sql`${interactions.action} <> 'conversar'`;
const byAction = {
	responder: sql<number>`count(*) filter (where ${interactions.action} = 'responder')::int`,
	abster_e_encaminhar: sql<number>`count(*) filter (where ${interactions.action} = 'abster_e_encaminhar')::int`,
	manter_fontes: sql<number>`count(*) filter (where ${interactions.action} = 'manter_fontes')::int`,
	conversar: sql<number>`count(*) filter (where ${interactions.action} = 'conversar')::int`,
};
const pct = (p: number) =>
	sql<
		number | null
	>`round(percentile_cont(${sql.raw(String(p))}) within group (order by ${interactions.latencyMs}) filter (where ${notSocial}))::int`;
/** Teto de perguntas encaminhadas lidas para o agrupamento (as mais recentes). */
export const HANDOFF_QUESTIONS_CAP = 5000;

export class InteractionsRepository implements IInteractionsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async create(
		data: CreateInteractionBody & { userId: string | null },
		withHandoff: boolean,
	) {
		return this.db.transaction(async (tx) => {
			const [interaction] = await tx
				.insert(interactions)
				.values(data)
				.returning();
			if (!withHandoff) return { interaction, handoff: null };
			const [handoff] = await tx
				.insert(handoffs)
				.values({ interactionId: interaction.id })
				.returning();
			return { interaction, handoff };
		});
	}

	async findAll({
		page,
		limit,
		action,
		q,
	}: { page: number; limit: number } & Pick<
		ListInteractionsQuery,
		"action" | "q"
	>) {
		const where = and(
			action ? eq(interactions.action, action) : undefined,
			matchTerms(q, [interactions.question, interactions.answer]),
		);
		const [rows, [{ value: total }]] = await Promise.all([
			this.db
				.select()
				.from(interactions)
				.where(where)
				.orderBy(desc(interactions.createdAt))
				.limit(limit)
				.offset((page - 1) * limit),
			this.db.select({ value: count() }).from(interactions).where(where),
		]);
		return { rows, total: Number(total) };
	}

	async findById(id: string) {
		const [row] = await this.db
			.select()
			.from(interactions)
			.where(eq(interactions.id, id))
			.limit(1);
		return row ?? null;
	}

	async countByAction({ from, to }: StatsQuery) {
		// Datas inclusivas: `to` cobre o dia inteiro
		const where = and(
			from
				? gte(interactions.createdAt, new Date(`${from}T00:00:00Z`))
				: undefined,
			to
				? lt(
						interactions.createdAt,
						new Date(Date.parse(`${to}T00:00:00Z`) + 86_400_000),
					)
				: undefined,
		);
		const rows = await this.db
			.select({ action: interactions.action, value: count() })
			.from(interactions)
			.where(where)
			.groupBy(interactions.action);
		return Object.fromEntries(rows.map((r) => [r.action, Number(r.value)]));
	}

	async metrics({
		from,
		to,
		bucket,
	}: Required<Pick<MetricsQuery, "from" | "to">> &
		Pick<MetricsQuery, "bucket">) {
		const where = and(
			gte(interactions.createdAt, new Date(`${from}T00:00:00${SP_OFFSET}`)),
			lt(
				interactions.createdAt,
				new Date(Date.parse(`${to}T00:00:00${SP_OFFSET}`) + 86_400_000),
			),
		);
		// bucket vem do enum validado ("day" | "week"); a semana do Postgres começa na segunda
		const start = sql<string>`to_char(date_trunc('${sql.raw(bucket)}', ${localTs}), 'YYYY-MM-DD')`;
		const [buckets, [overall], models, handoffQuestions] = await Promise.all([
			this.db
				.select({ start, ...byAction, latencyP50: pct(0.5) })
				.from(interactions)
				.where(where)
				.groupBy(sql`1`)
				.orderBy(sql`1`),
			this.db
				.select({ p50: pct(0.5), p90: pct(0.9) })
				.from(interactions)
				.where(where),
			this.db
				.select({
					model: interactions.model,
					count: sql<number>`count(*)::int`,
				})
				.from(interactions)
				.where(and(where, ne(interactions.action, "conversar")))
				.groupBy(interactions.model)
				.orderBy(sql`2 desc`),
			this.db
				.select({ question: interactions.question })
				.from(interactions)
				.where(and(where, eq(interactions.action, "abster_e_encaminhar")))
				.orderBy(desc(interactions.createdAt))
				.limit(HANDOFF_QUESTIONS_CAP),
		]);
		return {
			buckets,
			latency: overall ?? { p50: null, p90: null },
			models,
			handoffQuestions: handoffQuestions.map((r) => r.question),
		};
	}

	async countHandoffsByStatus() {
		const rows = await this.db
			.select({ status: handoffs.status, value: count() })
			.from(handoffs)
			.groupBy(handoffs.status);
		return Object.fromEntries(rows.map((r) => [r.status, Number(r.value)]));
	}
}
