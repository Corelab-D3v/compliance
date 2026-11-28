import { NotFoundError } from "@/core/errors/index.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
} from "@/modules/interactions/schemas/index.js";

export class InteractionsService implements IInteractionsService {
	private repo: IInteractionsRepository;
	constructor({
		interactionsRepository,
	}: {
		interactionsRepository: IInteractionsRepository;
	}) {
		this.repo = interactionsRepository;
	}

	async create(data: CreateInteractionBody) {
		// Toda resposta "vou chamar alguém" abre um item na fila da pessoa de compliance
		const withHandoff = data.action === "abster_e_encaminhar";
		const { interaction, handoff } = await this.repo.create(data, withHandoff);
		return { ...interaction, handoffId: handoff?.id ?? null };
	}

	async list(query: ListInteractionsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		const { rows, total } = await this.repo.findAll({
			page,
			limit,
			action: query.action,
		});
		return {
			data: rows,
			meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
		};
	}

	async getById(id: string) {
		const interaction = await this.repo.findById(id);
		if (!interaction) throw new NotFoundError("Interaction", id);
		return interaction;
	}
}
