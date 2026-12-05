import { NotFoundError } from "@/core/errors/index.js";
import type { IAttachmentsService } from "@/modules/attachments/interfaces/attachments.service.interface.js";
import type { IHandoffsRepository } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";
import type { IHandoffsService } from "@/modules/handoffs/interfaces/handoffs.service.interface.js";
import type {
	ListHandoffsQuery,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";

export class HandoffsService implements IHandoffsService {
	private repo: IHandoffsRepository;
	private attachments: IAttachmentsService;
	constructor({
		handoffsRepository,
		attachmentsService,
	}: {
		handoffsRepository: IHandoffsRepository;
		attachmentsService: IAttachmentsService;
	}) {
		this.repo = handoffsRepository;
		this.attachments = attachmentsService;
	}

	async list(query: ListHandoffsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		const { rows, total, byKind } = await this.repo.findAll({
			page,
			limit,
			status: query.status,
			kind: query.kind,
			q: query.q,
			from: query.from,
			to: query.to,
		});
		return {
			data: rows,
			meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
			byKind,
		};
	}

	async getById(id: string) {
		const handoff = await this.repo.findById(id);
		if (!handoff) throw new NotFoundError("Handoff", id);
		return handoff;
	}

	async update(id: string, data: UpdateHandoffBody, by: string) {
		if (!(await this.repo.update(id, data, by)))
			throw new NotFoundError("Handoff", id);
		const handoff = await this.getById(id);
		// Resolvido: os arquivos que o visitante enviou saem se a conversa já terminou (nunca lança)
		const { conversationId } = handoff.interaction;
		if (handoff.status === "resolved" && conversationId)
			await this.attachments.purgeConversation(conversationId);
		return handoff;
	}
}
