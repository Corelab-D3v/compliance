import type { FastifyReply, FastifyRequest } from "fastify";
import type { Incident } from "@/infra/db/schema/index.js";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type {
	IncidentParams,
	ListIncidentsQuery,
	UpdateIncidentBody,
} from "@/modules/incidents/schemas/index.js";
import { maskIp } from "@/shared/mask-ip.js";

/** Rota pública: IP mascarado, também dentro dos textos (incidentes antigos têm o IP completo no resumo). */
const toPublic = (i: Incident): Incident => {
	const masked = maskIp(i.ip);
	const hide = (t: string) => t.replaceAll(i.ip, masked);
	return {
		...i,
		ip: masked,
		summary: hide(i.summary),
		whereToLook: hide(i.whereToLook),
		immediateAction: hide(i.immediateAction),
	};
};

export class IncidentsController {
	private service: IIncidentsService;
	constructor({ incidentsService }: { incidentsService: IIncidentsService }) {
		this.service = incidentsService;
	}

	list = async (
		request: FastifyRequest<{ Querystring: ListIncidentsQuery }>,
		reply: FastifyReply,
	) => {
		const { data, meta } = await this.service.list(request.query);
		return reply.send({ data: data.map(toPublic), meta });
	};

	getById = async (
		request: FastifyRequest<{ Params: IncidentParams }>,
		reply: FastifyReply,
	) => reply.send(toPublic(await this.service.getById(request.params.id)));

	update = async (
		request: FastifyRequest<{
			Params: IncidentParams;
			Body: UpdateIncidentBody;
		}>,
		reply: FastifyReply,
	) =>
		reply.send(
			toPublic(
				await this.service.update(
					request.params.id,
					request.body,
					uidOf(request),
				),
			),
		);
}
