import {
	boolean,
	char,
	date,
	index,
	integer,
	pgEnum,
	pgTable,
	text,
	timestamp,
	unique,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";

export const documentFormat = pgEnum("document_format", ["md", "pdf"]);

/** Documentos oficiais do cenário (corpus do assistente). Nunca sobrescritos nem apagados. */
export const documents = pgTable(
	"documents",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		filename: varchar("filename", { length: 255 }).notNull(),
		// Identidade entre versões: mesmo título = mesmo documento
		title: varchar("title", { length: 255 }).notNull(),
		version: varchar("version", { length: 20 }).notNull(),
		validFrom: date("valid_from").notNull(),
		validTo: date("valid_to"),
		format: documentFormat("format").notNull(),
		text: text("text").notNull(),
		sha256: char("sha256", { length: 64 }).notNull(),
		sizeBytes: integer("size_bytes").notNull(),
		r2Key: varchar("r2_key", { length: 255 }).notNull(),
		active: boolean("active").notNull().default(true),
		uploadedIp: varchar("uploaded_ip", { length: 45 }),
		/** uid do admin que enviou e do que ativou/desativou por último (auditoria interna). */
		uploadedBy: varchar("uploaded_by", { length: 128 }),
		updatedBy: varchar("updated_by", { length: 128 }),
		createdAt: timestamp("created_at").notNull().defaultNow(),
		deactivatedAt: timestamp("deactivated_at"),
	},
	(t) => [
		unique("documents_title_version_unique").on(t.title, t.version),
		index("documents_title_active_idx").on(t.title, t.active),
	],
);

export type DocumentRow = typeof documents.$inferSelect;
export type NewDocumentRow = typeof documents.$inferInsert;
