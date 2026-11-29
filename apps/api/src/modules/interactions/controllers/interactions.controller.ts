import type { FastifyReply, FastifyRequest } from "fastify";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	InteractionParams,
	ListInteractionsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";
import { maskIp } from "@/shared/mask-ip.js";

/** Rota pública: IP mascarado (LGPD). O banco guarda o completo para as regras de incidente. */
const toPublic = <T extends { clientIp: string | null }>(i: T): T => ({
	...i,
	clientIp: i.clientIp && maskIp(i.clientIp),
});

export class InteractionsController {
	private service: IInteractionsService;
	constructor({
		interactionsService,
	}: {
		interactionsService: IInteractionsService;
	}) {
		this.service = interactionsService;
	}

	create = async (
		request: FastifyRequest<{ Body: CreateInteractionBody }>,
		reply: FastifyReply,
	) => {
		const created = await this.service.create(request.body);
		return reply.status(201).send(toPublic(created));
	};

	list = async (
		request: FastifyRequest<{ Querystring: ListInteractionsQuery }>,
		reply: FastifyReply,
	) => {
		const { data, meta } = await this.service.list(request.query);
		return reply.send({ data: data.map(toPublic), meta });
	};

	getById = async (
		request: FastifyRequest<{ Params: InteractionParams }>,
		reply: FastifyReply,
	) => {
		return reply.send(toPublic(await this.service.getById(request.params.id)));
	};

	stats = async (
		request: FastifyRequest<{ Querystring: StatsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.stats(request.query));
}
