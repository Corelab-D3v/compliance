import { and, asc, eq, isNotNull, or, sql } from "drizzle-orm";
import type { Db } from "@/infra/db/client.js";
import {
	type AttachmentExtraction,
	attachments,
	endedConversations,
	handoffs,
	interactions,
	type NewAttachmentRow,
} from "@/infra/db/schema/index.js";
import type { IAttachmentsRepository } from "@/modules/attachments/interfaces/attachments.repository.interface.js";

// Encaminhamento ainda não resolvido na conversa do anexo: a equipe precisa dos arquivos
const openHandoffIn = (conversationId: unknown) => sql`exists (
	select 1 from ${handoffs}
	join ${interactions} on ${interactions.id} = ${handoffs.interactionId}
	where ${interactions.conversationId} = ${conversationId}
	and ${handoffs.status} <> 'resolved'
)`;

export class AttachmentsRepository implements IAttachmentsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async create(row: NewAttachmentRow) {
		const [created] = await this.db.insert(attachments).values(row).returning();
		return created;
	}

	findByHandoff(handoffId: string, conversationId: string | null) {
		const byHandoff = eq(attachments.handoffId, handoffId);
		return this.db
			.select()
			.from(attachments)
			.where(
				conversationId
					? or(byHandoff, eq(attachments.conversationId, conversationId))
					: byHandoff,
			)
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

	async conversationState(conversationId: string) {
		const {
			rows: [row],
		} = await this.db.execute<{
			ended: boolean;
			files: number;
			open_handoff: boolean;
		}>(sql`select
			exists (select 1 from ${endedConversations} where ${endedConversations.conversationId} = ${conversationId}) as "ended",
			(select count(*)::int from ${attachments} where ${attachments.conversationId} = ${conversationId}) as "files",
			${openHandoffIn(conversationId)} as "open_handoff"`);
		return {
			ended: row.ended,
			files: Number(row.files),
			openHandoff: row.open_handoff,
		};
	}

	async filenamesByConversation(conversationId: string) {
		const rows = await this.db
			.select({ filename: attachments.filename })
			.from(attachments)
			.where(eq(attachments.conversationId, conversationId))
			.orderBy(asc(attachments.createdAt));
		return rows.map((r) => r.filename);
	}

	async markEnded(conversationId: string) {
		await this.db
			.insert(endedConversations)
			.values({ conversationId })
			.onConflictDoNothing();
	}

	findDeletable({
		conversationId,
		inactiveHours,
		limit,
	}: {
		conversationId?: string;
		inactiveHours: number;
		limit: number;
	}) {
		const conv = attachments.conversationId;
		// Última atividade: a troca ou o arquivo mais recente (greatest ignora NULL: conversa só com arquivo conta pelo envio)
		const lastActivity = sql`greatest(
			(select max(${interactions.createdAt}) from ${interactions} where ${interactions.conversationId} = ${conv}),
			(select max(a2.created_at) from ${attachments} a2 where a2.conversation_id = ${conv})
		)`;
		return this.db
			.select()
			.from(attachments)
			.where(
				and(
					// Anexos de encaminhamento (do analista) nunca entram aqui
					isNotNull(conv),
					conversationId ? eq(conv, conversationId) : undefined,
					sql`not ${openHandoffIn(conv)}`,
					or(
						sql`exists (select 1 from ${endedConversations} where ${endedConversations.conversationId} = ${conv})`,
						// Corte calculado no banco: created_at é timestamp sem fuso, gravado no relógio do banco
						sql`${lastActivity} < now() - make_interval(secs => ${inactiveHours * 3600})`,
					),
				),
			)
			.orderBy(asc(attachments.createdAt))
			.limit(limit);
	}

	async setExtraction(id: string, extraction: AttachmentExtraction) {
		await this.db
			.update(attachments)
			.set({ extraction })
			.where(eq(attachments.id, id));
	}

	async deleteById(id: string) {
		await this.db.delete(attachments).where(eq(attachments.id, id));
	}
}
