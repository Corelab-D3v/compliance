import type { FastifyReply, FastifyRequest } from "fastify";
import type { IHandoffsService } from "@/modules/handoffs/interfaces/handoffs.service.interface.js";
import type {
	HandoffParams,
	ListHandoffsQuery,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";

export class HandoffsController {
	private service: IHandoffsService;
	constructor({ handoffsService }: { handoffsService: IHandoffsService }) {
		this.service = handoffsService;
	}

	list = async (
		request: FastifyRequest<{ Querystring: ListHandoffsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.list(request.query));

	getById = async (
		request: FastifyRequest<{ Params: HandoffParams }>,
		reply: FastifyReply,
	) => reply.send(await this.service.getById(request.params.id));

	update = async (
		request: FastifyRequest<{ Params: HandoffParams; Body: UpdateHandoffBody }>,
		reply: FastifyReply,
	) => reply.send(await this.service.update(request.params.id, request.body));
}
