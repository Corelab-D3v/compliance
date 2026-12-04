import { and, count, desc, eq, gte, lt } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { handoffs, interactions } from "@/infra/db/schema/index.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";
import { matchTerms } from "@/shared/search.js";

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

	async countHandoffsByStatus() {
		const rows = await this.db
			.select({ status: handoffs.status, value: count() })
			.from(handoffs)
			.groupBy(handoffs.status);
		return Object.fromEntries(rows.map((r) => [r.status, Number(r.value)]));
	}
}
