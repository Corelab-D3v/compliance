import { asc, eq } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import { attachments, type NewAttachmentRow } from "@/infra/db/schema/index.js";
import type { IAttachmentsRepository } from "@/modules/attachments/interfaces/attachments.repository.interface.js";

export class AttachmentsRepository implements IAttachmentsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async create(row: NewAttachmentRow) {
		const [created] = await this.db.insert(attachments).values(row).returning();
		return created;
	}

	findByHandoff(handoffId: string) {
		return this.db
			.select()
			.from(attachments)
			.where(eq(attachments.handoffId, handoffId))
			.orderBy(asc(attachments.createdAt));
	}

	async findById(id: string) {
		const [row] = await this.db
			.select()
			.from(attachments)
			.where(eq(attachments.id, id))
			.limit(1);
		return row ?? null;
	}
}
