import { and, count, desc, eq, sql } from "drizzle-orm";
import { ConflictError } from "@/core/errors/index.js";
import type { Db } from "@/infra/db/client.js";
import { isUniqueViolation } from "@/infra/db/errors.js";
import { documents, type NewDocumentRow } from "@/infra/db/schema/index.js";
import type { IDocumentsRepository } from "@/modules/documents/interfaces/documents.repository.interface.js";
import { supersede } from "@/modules/documents/services/supersede.js";
import { matchTerms } from "@/shared/search.js";

export class DocumentsRepository implements IDocumentsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async findActiveBySha(sha256: string) {
		const [row] = await this.db
			.select()
			.from(documents)
			.where(and(eq(documents.sha256, sha256), eq(documents.active, true)))
			.limit(1);
		return row ?? null;
	}

	async createVersion(row: NewDocumentRow, write: () => Promise<void>) {
		try {
			return await this.db.transaction(async (tx) => {
				// Serializa uploads do mesmo título, mesmo sem linha existente (título novo): o FOR UPDATE sozinho não basta
				await tx.execute(
					sql`SELECT pg_advisory_xact_lock(hashtext(${row.title}))`,
				);
				const [previous] = await tx
					.select()
					.from(documents)
					.where(
						and(eq(documents.title, row.title), eq(documents.active, true)),
					)
					.orderBy(desc(documents.validFrom))
					.limit(1)
					.for("update");
				const decision = supersede(previous ?? null, row.validFrom as string);
				if ("conflict" in decision)
					throw new ConflictError(
						`A versão ${previous?.version} de "${row.title}" já vale desde ${previous?.validFrom}; a nova precisa começar depois.`,
					);
				if (previous && decision.previousValidTo !== previous.validTo)
					await tx
						.update(documents)
						.set({ validTo: decision.previousValidTo })
						.where(eq(documents.id, previous.id));
				const [created] = await tx.insert(documents).values(row).returning();
				await write();
				return created;
			});
		} catch (error) {
			if (isUniqueViolation(error))
				throw new ConflictError(
					`Já existe a versão ${row.version} de "${row.title}".`,
				);
			throw error;
		}
	}

	async findAll({
		page,
		limit,
		active,
		q,
	}: {
		page: number;
		limit: number;
		active?: boolean;
		q?: string;
	}) {
		const where = and(
			active === undefined ? undefined : eq(documents.active, active),
			matchTerms(q, [documents.title, documents.version, documents.text]),
		);
		const [rows, [{ value: total }]] = await Promise.all([
			this.db
				.select()
				.from(documents)
				.where(where)
				.orderBy(desc(documents.createdAt))
				.limit(limit)
				.offset((page - 1) * limit),
			this.db.select({ value: count() }).from(documents).where(where),
		]);
		return { rows, total: Number(total) };
	}

	async findById(id: string) {
		const [row] = await this.db
			.select()
			.from(documents)
			.where(eq(documents.id, id))
			.limit(1);
		return row ?? null;
	}

	async findActive() {
		return this.db
			.select()
			.from(documents)
			.where(eq(documents.active, true))
			.orderBy(documents.filename);
	}

	async setActive(id: string, active: boolean, by: string) {
		const [row] = await this.db
			.update(documents)
			.set({
				active,
				deactivatedAt: active ? null : new Date(),
				updatedBy: by,
			})
			.where(eq(documents.id, id))
			.returning();
		return row ?? null;
	}
}
