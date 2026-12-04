import { and, count, desc, eq, gte, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import {
	type IncidentStatus,
	incidents,
	type NewIncident,
} from "@/infra/db/schema/index.js";
import type { IIncidentsRepository } from "@/modules/incidents/interfaces/incidents.repository.interface.js";
import { createdBetween } from "@/shared/date-range.js";
import { maskIpSql } from "@/shared/mask-ip.js";
import { matchTerms } from "@/shared/search.js";

export class IncidentsRepository implements IIncidentsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async createIfNoRecent(row: NewIncident, since: Date) {
		return this.db.transaction(async (tx) => {
			// Serializa avaliações simultâneas da mesma regra e IP (rajada de requisições): só uma abre o incidente
			await tx.execute(
				sql`SELECT pg_advisory_xact_lock(hashtext(${`${row.rule}:${row.ip}`}))`,
			);
			const [recent] = await tx
				.select({ id: incidents.id })
				.from(incidents)
				.where(
					and(
						eq(incidents.rule, row.rule),
						eq(incidents.ip, row.ip),
						gte(incidents.createdAt, since),
					),
				)
				.limit(1);
			if (recent) return null;
			const [created] = await tx.insert(incidents).values(row).returning();
			return created;
		});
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
		status?: IncidentStatus;
		q?: string;
		from?: string;
		to?: string;
	}) {
		// Nunca o IP cru: só a forma mascarada, também dentro do resumo (incidentes antigos o têm inteiro)
		const ip = maskIpSql(incidents.ip);
		const where = and(
			status ? eq(incidents.status, status) : undefined,
			createdBetween(incidents.createdAt, { from, to }),
			matchTerms(q, [
				sql`replace(${incidents.rule}::text, '_', ' ')`,
				sql`replace(${incidents.summary}, ${incidents.ip}, ${ip})`,
				ip,
			]),
		);
		const [rows, [{ value: total }]] = await Promise.all([
			this.db
				.select()
				.from(incidents)
				.where(where)
				.orderBy(desc(incidents.createdAt))
				.limit(limit)
				.offset((page - 1) * limit),
			this.db.select({ value: count() }).from(incidents).where(where),
		]);
		return { rows, total: Number(total) };
	}

	async findById(id: string) {
		const [row] = await this.db
			.select()
			.from(incidents)
			.where(eq(incidents.id, id))
			.limit(1);
		return row ?? null;
	}

	async updateStatus(id: string, status: IncidentStatus, by: string) {
		return this.update(id, { status, updatedBy: by });
	}

	async update(id: string, patch: Partial<NewIncident>) {
		const [row] = await this.db
			.update(incidents)
			.set(patch)
			.where(eq(incidents.id, id))
			.returning();
		return row ?? null;
	}
}
