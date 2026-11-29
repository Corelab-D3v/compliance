import type { FastifyBaseLogger } from "fastify";
import { NotFoundError } from "@/core/errors/index.js";
import type { ISecurityEventsRepository } from "@/modules/incidents/interfaces/security-events.repository.interface.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

export class InteractionsService implements IInteractionsService {
	private repo: IInteractionsRepository;
	private securityEvents: ISecurityEventsRepository;
	private logger: FastifyBaseLogger;
	constructor({
		interactionsRepository,
		securityEventsRepository,
		logger,
	}: {
		interactionsRepository: IInteractionsRepository;
		securityEventsRepository: ISecurityEventsRepository;
		logger: FastifyBaseLogger;
	}) {
		this.repo = interactionsRepository;
		this.securityEvents = securityEventsRepository;
		this.logger = logger;
	}

	async create(data: CreateInteractionBody) {
		// Toda resposta "vou chamar alguém" abre um item na fila da pessoa de compliance
		const withHandoff = data.action === "abster_e_encaminhar";
		const { interaction, handoff } = await this.repo.create(data, withHandoff);
		// Manipulação barrada conta para a regra de ataque ao assistente; fora do caminho da resposta
		const ip = data.clientIp;
		if (data.action === "manter_fontes" && ip)
			Promise.resolve()
				.then(() =>
					this.securityEvents.record({
						ip,
						type: "manipulation",
						method: "POST",
						path: `/interactions/${interaction.id}`,
						status: 201,
					}),
				)
				.catch((err) =>
					this.logger.error(err, "falha ao gravar evento de manipulação"),
				);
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
		const total =
			actions.responder + actions.abster_e_encaminhar + actions.manter_fontes;
		return {
			total,
			byAction: actions,
			abstentionRate: total ? actions.abster_e_encaminhar / total : null,
			handoffs: {
				pending: byStatus.pending ?? 0,
				in_progress: byStatus.in_progress ?? 0,
				resolved: byStatus.resolved ?? 0,
			},
		};
	}
}
