import type { FastifyReply, FastifyRequest } from "fastify";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	InteractionParams,
	ListInteractionsQuery,
	MetricsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";
import {
	withMaskedClientIp as toPublic,
	toPublicInteraction,
} from "@/shared/mask-ip.js";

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
		// Dono vem só do ID token que o assistente repassou (nunca do corpo); token inválido = anônimo
		const created = await this.service.create(
			request.body,
			request.user?.uid ?? null,
		);
		return reply.status(201).send(toPublic(created));
	};

	list = async (
		request: FastifyRequest<{ Querystring: ListInteractionsQuery }>,
		reply: FastifyReply,
	) => {
		const { data, meta } = await this.service.list(request.query);
		const admin = request.user?.admin === true;
		return reply.send({
			data: data.map((i) => toPublicInteraction(i, admin)),
			meta,
		});
	};

	getById = async (
		request: FastifyRequest<{ Params: InteractionParams }>,
		reply: FastifyReply,
	) => {
		return reply.send(
			toPublicInteraction(
				await this.service.getById(request.params.id),
				request.user?.admin === true,
			),
		);
	};

	stats = async (
		request: FastifyRequest<{ Querystring: StatsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.stats(request.query));

	metrics = async (
		request: FastifyRequest<{ Querystring: MetricsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.metrics(request.query));
}
