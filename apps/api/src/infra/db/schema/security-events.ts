import {
	index,
	integer,
	pgEnum,
	pgTable,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";

export const securityEventType = pgEnum("security_event_type", [
	"not_found",
	"bad_key",
	"rate_limited",
	"manipulation",
	"upload_rejected",
]);

/** Requisição suspeita (404, chave errada, 429, upload recusado, manipulação do assistente), base das regras de incidente. */
export const securityEvents = pgTable(
	"security_events",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		ip: varchar("ip", { length: 45 }).notNull(),
		type: securityEventType("type").notNull(),
		method: varchar("method", { length: 10 }),
		path: varchar("path", { length: 200 }),
		status: integer("status"),
	},
	(t) => [
		index("security_events_ip_type_created_at_idx").on(
			t.ip,
			t.type,
			t.createdAt,
		),
	],
);

export type SecurityEvent = typeof securityEvents.$inferSelect;
export type NewSecurityEvent = typeof securityEvents.$inferInsert;
export type SecurityEventType = (typeof securityEventType.enumValues)[number];
