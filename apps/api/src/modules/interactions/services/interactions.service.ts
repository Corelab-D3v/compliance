import { NotFoundError } from "@/core/errors/index.js";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

export class InteractionsService implements IInteractionsService {
	private repo: IInteractionsRepository;
	private incidents: IIncidentsService;
	constructor({
		interactionsRepository,
		incidentsService,
	}: {
		interactionsRepository: IInteractionsRepository;
		incidentsService: IIncidentsService;
	}) {
		this.repo = interactionsRepository;
		this.incidents = incidentsService;
	}

	async create(data: CreateInteractionBody, userId: string | null = null) {
		// Toda resposta "vou chamar alguém" abre um item na fila da pessoa de compliance
		const withHandoff = data.action === "abster_e_encaminhar";
		const { interaction, handoff } = await this.repo.create(
			{ ...data, userId },
			withHandoff,
		);
		// Manipulação barrada conta para a regra de ataque ao assistente; fora do caminho da resposta
		const ip = data.clientIp;
		if (data.action === "manter_fontes" && ip)
			// track grava, avalia as regras e nunca lança
			void this.incidents.track({
				ip,
				type: "manipulation",
				method: "POST",
				path: `/interaction/${interaction.id}`,
				status: 201,
			});
		return { ...interaction, handoffId: handoff?.id ?? null };
	}

	async list(query: ListInteractionsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		const { rows, total } = await this.repo.findAll({
			page,
			limit,
			action: query.action,
			q: query.q,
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

	async stats(query: StatsQuery) {
		const [byAction, byStatus] = await Promise.all([
			this.repo.countByAction(query),
			this.repo.countHandoffsByStatus(),
		]);
		const actions = {
			responder: byAction.responder ?? 0,
			abster_e_encaminhar: byAction.abster_e_encaminhar ?? 0,
			manter_fontes: byAction.manter_fontes ?? 0,
		};
		// Conversa social ("oi") fica fora do total: não dilui a taxa de abstenção
		const total =
			actions.responder + actions.abster_e_encaminhar + actions.manter_fontes;
		return {
			total,
			byAction: { ...actions, conversar: byAction.conversar ?? 0 },
			abstentionRate: total ? actions.abster_e_encaminhar / total : null,
			handoffs: {
				pending: byStatus.pending ?? 0,
				in_progress: byStatus.in_progress ?? 0,
				resolved: byStatus.resolved ?? 0,
			},
		};
	}
}
