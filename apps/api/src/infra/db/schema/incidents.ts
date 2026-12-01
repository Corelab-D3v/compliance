import {
	boolean,
	index,
	integer,
	jsonb,
	pgEnum,
	pgTable,
	text,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";

export const incidentRule = pgEnum("incident_rule", [
	"varredura",
	"forca_bruta",
	"abuso",
	"ataque_assistente",
	"upload_suspeito",
]);

export const incidentStatus = pgEnum("incident_status", [
	"open",
	"acknowledged",
	"resolved",
]);

export type IncidentSampleEvent = {
	createdAt: string;
	type: string;
	method: string | null;
	path: string | null;
	status: number | null;
};

/** Um IP passou do limiar de uma regra; resumo em texto padrão, reescrito pela IA quando ela responde. */
export const incidents = pgTable(
	"incidents",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		rule: incidentRule("rule").notNull(),
		ip: varchar("ip", { length: 45 }).notNull(),
		eventCount: integer("event_count").notNull(),
		windowStart: timestamp("window_start").notNull(),
		windowEnd: timestamp("window_end").notNull(),
		sample: jsonb("sample").$type<IncidentSampleEvent[]>().notNull(),
		summary: text("summary").notNull(),
		whereToLook: text("where_to_look").notNull(),
		immediateAction: text("immediate_action").notNull(),
		aiGenerated: boolean("ai_generated").notNull().default(false),
		status: incidentStatus("status").notNull().default("open"),
		emailedAt: timestamp("emailed_at"),
		/** uid do admin que mudou o status por último (auditoria interna). */
		updatedBy: varchar("updated_by", { length: 128 }),
	},
	(t) => [
		index("incidents_rule_ip_created_at_idx").on(t.rule, t.ip, t.createdAt),
	],
);

export type Incident = typeof incidents.$inferSelect;
export type NewIncident = typeof incidents.$inferInsert;
export type IncidentRule = (typeof incidentRule.enumValues)[number];
export type IncidentStatus = (typeof incidentStatus.enumValues)[number];
