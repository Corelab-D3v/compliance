import {
	char,
	index,
	integer,
	pgTable,
	timestamp,
	uuid,
	varchar,
} from "drizzle-orm/pg-core";
import { handoffs } from "./handoffs.js";

/** Imagem ou PDF que a pessoa de compliance anexa ao atender um encaminhamento. Arquivo no R2. */
export const attachments = pgTable(
	"attachments",
	{
		id: uuid("id").primaryKey().defaultRandom(),
		handoffId: uuid("handoff_id")
			.notNull()
			.references(() => handoffs.id, { onDelete: "cascade" }),
		filename: varchar("filename", { length: 255 }).notNull(),
		mime: varchar("mime", { length: 100 }).notNull(),
		sizeBytes: integer("size_bytes").notNull(),
		sha256: char("sha256", { length: 64 }).notNull(),
		r2Key: varchar("r2_key", { length: 255 }).notNull(),
		uploadedIp: varchar("uploaded_ip", { length: 45 }),
		createdAt: timestamp("created_at").notNull().defaultNow(),
	},
	(t) => [index("attachments_handoff_id_idx").on(t.handoffId)],
);

export type AttachmentRow = typeof attachments.$inferSelect;
export type NewAttachmentRow = typeof attachments.$inferInsert;
