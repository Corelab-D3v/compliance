import { and, count, desc, eq, gte, lt } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import {
	type SecurityEventType,
	securityEvents,
} from "@/infra/db/schema/index.js";
import type {
	ISecurityEventsRepository,
	SecurityEventInput,
} from "@/modules/incidents/interfaces/security-events.repository.interface.js";

export class SecurityEventsRepository implements ISecurityEventsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async record(e: SecurityEventInput) {
		await this.db.insert(securityEvents).values(e);
	}

	async deleteOlderThan(cutoff: Date) {
		await this.db
			.delete(securityEvents)
			.where(lt(securityEvents.createdAt, cutoff));
	}

	private recent(ip: string, type: SecurityEventType, since: Date) {
		return and(
			eq(securityEvents.ip, ip),
			eq(securityEvents.type, type),
			gte(securityEvents.createdAt, since),
		);
	}

	async countSince(ip: string, type: SecurityEventType, since: Date) {
		const [{ value }] = await this.db
			.select({ value: count() })
			.from(securityEvents)
			.where(this.recent(ip, type, since));
		return Number(value);
	}

	async sample(
		ip: string,
		type: SecurityEventType,
		since: Date,
		limit: number,
	) {
		return this.db
			.select()
			.from(securityEvents)
			.where(this.recent(ip, type, since))
			.orderBy(desc(securityEvents.createdAt))
			.limit(limit);
	}
}
