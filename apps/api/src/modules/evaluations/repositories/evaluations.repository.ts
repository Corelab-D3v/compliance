import { count, desc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { evaluations, type NewEvaluationRow } from "@/infra/db/schema/index.js";
import type { IEvaluationsRepository } from "@/modules/evaluations/interfaces/evaluations.repository.interface.js";

export class EvaluationsRepository implements IEvaluationsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async create(row: NewEvaluationRow) {
		const [created] = await this.db.insert(evaluations).values(row).returning();
		return created;
	}

	async findAll({ page, limit }: { page: number; limit: number }) {
		const [rows, [{ value: total }]] = await Promise.all([
			this.db
				.select()
				.from(evaluations)
				.orderBy(desc(evaluations.createdAt))
				.limit(limit)
				.offset((page - 1) * limit),
			this.db.select({ value: count() }).from(evaluations),
		]);
		return { rows, total: Number(total) };
	}

	async findLatest() {
		const [row] = await this.db
			.select()
			.from(evaluations)
			.orderBy(desc(evaluations.createdAt))
			.limit(1);
		return row ?? null;
	}

	async findById(id: string) {
		const [row] = await this.db
			.select()
			.from(evaluations)
			.where(eq(evaluations.id, id))
			.limit(1);
		return row ?? null;
	}

	async findByIds(ids: string[]) {
		return this.db
			.select()
			.from(evaluations)
			.where(inArray(evaluations.id, ids));
	}
}
