import { and, asc, eq, inArray, isNotNull, or } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import {
	attachments,
	handoffs,
	interactions,
	memoryConsents,
} from "@/infra/db/schema/index.js";
import type { IMeRepository } from "@/modules/me/interfaces/me.repository.interface.js";

export class MeRepository implements IMeRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	private ownConversations(uid: string) {
		return this.db
			.selectDistinct({ id: interactions.conversationId })
			.from(interactions)
			.where(
				and(
					eq(interactions.userId, uid),
					isNotNull(interactions.conversationId),
				),
			);
	}

	private ownHandoffs(uid: string) {
		return this.db
			.select({ id: handoffs.id })
			.from(handoffs)
			.innerJoin(interactions, eq(interactions.id, handoffs.interactionId))
			.where(eq(interactions.userId, uid));
	}

	private ownFiles(uid: string) {
		return or(
			inArray(attachments.conversationId, this.ownConversations(uid)),
			inArray(attachments.handoffId, this.ownHandoffs(uid)),
		);
	}

	async exportData(uid: string) {
		const [rows, handoffRows, files] = await Promise.all([
			this.db
				.select()
				.from(interactions)
				.where(eq(interactions.userId, uid))
				.orderBy(asc(interactions.createdAt)),
			this.db
				.select({
					id: handoffs.id,
					interactionId: handoffs.interactionId,
					status: handoffs.status,
					resolution: handoffs.resolution,
					decision: handoffs.decision,
					resolvedAt: handoffs.resolvedAt,
					createdAt: handoffs.createdAt,
				})
				.from(handoffs)
				.innerJoin(interactions, eq(interactions.id, handoffs.interactionId))
				.where(eq(interactions.userId, uid))
				.orderBy(asc(handoffs.createdAt)),
			this.db
				.select({
					id: attachments.id,
					conversationId: attachments.conversationId,
					handoffId: attachments.handoffId,
					filename: attachments.filename,
					mime: attachments.mime,
					sizeBytes: attachments.sizeBytes,
					extraction: attachments.extraction,
					createdAt: attachments.createdAt,
				})
				.from(attachments)
				.where(this.ownFiles(uid))
				.orderBy(asc(attachments.createdAt)),
		]);
		return { interactions: rows, handoffs: handoffRows, files };
	}

	filesOf(uid: string) {
		return this.db
			.select({ id: attachments.id, r2Key: attachments.r2Key })
			.from(attachments)
			.where(this.ownFiles(uid));
	}

	async memoryEnabled(uid: string) {
		const [row] = await this.db
			.select({ enabled: memoryConsents.enabled })
			.from(memoryConsents)
			.where(eq(memoryConsents.userId, uid));
		// Sem linha = ligado (padrão)
		return row?.enabled ?? true;
	}

	async setMemoryEnabled(uid: string, enabled: boolean) {
		await this.db
			.insert(memoryConsents)
			.values({ userId: uid, enabled })
			.onConflictDoUpdate({
				target: memoryConsents.userId,
				set: { enabled, enabledAt: new Date() },
			});
	}

	deleteAll(uid: string, fileIds: string[]) {
		return this.db.transaction(async (tx) => {
			if (fileIds.length)
				await tx.delete(attachments).where(inArray(attachments.id, fileIds));
			// Encaminhamentos (e anexos deles) saem em cascata pela FK
			const deleted = await tx
				.delete(interactions)
				.where(eq(interactions.userId, uid))
				.returning({ id: interactions.id });
			await tx.delete(memoryConsents).where(eq(memoryConsents.userId, uid));
			return { interactions: deleted.length };
		});
	}
}
