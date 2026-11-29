import type { FastifyReply, FastifyRequest } from "fastify";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type {
	IncidentParams,
	ListIncidentsQuery,
	UpdateIncidentBody,
} from "@/modules/incidents/schemas/index.js";

export class IncidentsController {
	private service: IIncidentsService;
	constructor({ incidentsService }: { incidentsService: IIncidentsService }) {
		this.service = incidentsService;
	}

	list = async (
		request: FastifyRequest<{ Querystring: ListIncidentsQuery }>,
		reply: FastifyReply,
	) => reply.send(await this.service.list(request.query));

	getById = async (
		request: FastifyRequest<{ Params: IncidentParams }>,
		reply: FastifyReply,
	) => reply.send(await this.service.getById(request.params.id));

	update = async (
		request: FastifyRequest<{
			Params: IncidentParams;
			Body: UpdateIncidentBody;
		}>,
		reply: FastifyReply,
	) => reply.send(await this.service.update(request.params.id, request.body));
}
