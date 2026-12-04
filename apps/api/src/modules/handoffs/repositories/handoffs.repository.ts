import { and, asc, count, eq } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { handoffs, interactions } from "@/infra/db/schema/index.js";
import type {
	HandoffWithInteraction,
	IHandoffsRepository,
} from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";
import type {
	HandoffStatus,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";
import { createdBetween } from "@/shared/date-range.js";
import { matchTerms } from "@/shared/search.js";

const toDto = ({
	handoffs: { interactionId: _, ...handoff },
	interactions: interaction,
}: {
	handoffs: typeof handoffs.$inferSelect;
	interactions: typeof interactions.$inferSelect;
}): HandoffWithInteraction => ({ ...handoff, interaction });

export class HandoffsRepository implements IHandoffsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	private select() {
		return this.db
			.select()
			.from(handoffs)
			.innerJoin(interactions, eq(handoffs.interactionId, interactions.id));
	}

	async findAll({
		page,
		limit,
		status,
		q,
		from,
		to,
	}: {
		page: number;
		limit: number;
		status?: HandoffStatus;
		q?: string;
		from?: string;
		to?: string;
	}) {
		const where = and(
			status ? eq(handoffs.status, status) : undefined,
			createdBetween(handoffs.createdAt, { from, to }),
			matchTerms(q, [
				interactions.question,
				interactions.answer,
				handoffs.resolution,
			]),
		);
		const [rows, [{ value: total }]] = await Promise.all([
			// Fila: os mais antigos primeiro
			this.select()
				.where(where)
				.orderBy(asc(handoffs.createdAt))
				.limit(limit)
				.offset((page - 1) * limit),
			// Mesmo join da lista: a busca olha a pergunta e a resposta
			this.db
				.select({ value: count() })
				.from(handoffs)
				.innerJoin(interactions, eq(handoffs.interactionId, interactions.id))
				.where(where),
		]);
		return { rows: rows.map(toDto), total: Number(total) };
	}

	async findById(id: string) {
		const [row] = await this.select().where(eq(handoffs.id, id)).limit(1);
		return row ? toDto(row) : null;
	}

	async update(
		id: string,
		{ status, resolution }: UpdateHandoffBody,
		by: string,
	) {
		const resolved = status === "resolved";
		const updated = await this.db
			.update(handoffs)
			.set({
				status,
				resolution: resolved ? resolution : (resolution ?? null),
				resolvedAt: resolved ? new Date() : null,
				resolvedBy: resolved ? by : null,
				updatedAt: new Date(),
			})
			.where(eq(handoffs.id, id))
			.returning({ id: handoffs.id });
		return updated.length > 0;
	}
}
