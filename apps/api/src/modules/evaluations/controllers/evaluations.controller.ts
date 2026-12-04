import type { FastifyReply, FastifyRequest } from "fastify";
import type { IEvaluationsService } from "@/modules/evaluations/interfaces/evaluations.service.interface.js";
import type {
	CompareQuery,
	CreateEvaluationBody,
	EvaluationParams,
	ListEvaluationsQuery,
} from "@/modules/evaluations/schemas/index.js";

export class EvaluationsController {
	private service: IEvaluationsService;
	constructor({
		evaluationsService,
	}: {
		evaluationsService: IEvaluationsService;
	}) {
		this.service = evaluationsService;
	}

	create = async (
		request: FastifyRequest<{ Body: CreateEvaluationBody }>,
		reply: FastifyReply,
	) => reply.status(201).send(await this.service.create(request.body));

	list = async (
		request: FastifyRequest<{ Querystring: ListEvaluationsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.list(request.query));

	latest = async (_request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.latest());

	report = async (
		request: FastifyRequest<{ Params: EvaluationParams }>,
		reply: FastifyReply,
	) => reply.redirect(await this.service.reportUrl(request.params.id), 302);

	compare = async (
		request: FastifyRequest<{ Querystring: CompareQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.compare(request.query.ids));

	compareOptions = async (_request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.compareOptions());
}
