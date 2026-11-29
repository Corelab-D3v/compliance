import type {
	SecurityEvent,
	SecurityEventType,
} from "@/infra/db/schema/index.js";

export type SecurityEventInput = {
	ip: string;
	type: SecurityEventType;
	method: string | null;
	path: string | null;
	status: number | null;
};

export interface ISecurityEventsRepository {
	record(e: SecurityEventInput): Promise<void>;
	/** Apaga os eventos criados antes de `cutoff` (retenção). */
	deleteOlderThan(cutoff: Date): Promise<void>;
	countSince(ip: string, type: SecurityEventType, since: Date): Promise<number>;
	sample(
		ip: string,
		type: SecurityEventType,
		since: Date,
		limit: number,
	): Promise<SecurityEvent[]>;
}
