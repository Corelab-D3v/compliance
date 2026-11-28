import type { FastifyReply, FastifyRequest } from "fastify";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	InteractionParams,
	ListInteractionsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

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
		return reply.status(201).send(created);
	};

	list = async (
		request: FastifyRequest<{ Querystring: ListInteractionsQuery }>,
		reply: FastifyReply,
	) => {
		return reply.send(await this.service.list(request.query));
	};

	getById = async (
		request: FastifyRequest<{ Params: InteractionParams }>,
		reply: FastifyReply,
	) => {
		return reply.send(await this.service.getById(request.params.id));
	};

	stats = async (
		request: FastifyRequest<{ Querystring: StatsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.stats(request.query));
}
