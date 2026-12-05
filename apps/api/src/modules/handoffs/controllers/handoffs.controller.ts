import type { FastifyReply, FastifyRequest } from "fastify";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import type { IHandoffsService } from "@/modules/handoffs/interfaces/handoffs.service.interface.js";
import type {
	HandoffParams,
	ListHandoffsQuery,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";
import { toPublicInteraction } from "@/shared/mask-ip.js";

/** Rota pública: IP de quem perguntou mascarado (LGPD); conversationId só para admin. */
const toPublic = <
	T extends {
		interaction: { clientIp: string | null; conversationId: string | null };
	},
>(
	h: T,
	request: FastifyRequest,
): T => ({
	...h,
	interaction: toPublicInteraction(h.interaction, request.user?.admin === true),
});

export class HandoffsController {
	private service: IHandoffsService;
	constructor({ handoffsService }: { handoffsService: IHandoffsService }) {
		this.service = handoffsService;
	}

	list = async (
		request: FastifyRequest<{ Querystring: ListHandoffsQuery }>,
		reply: FastifyReply,
	) => {
		const { data, meta, byKind } = await this.service.list(request.query);
		return reply.send({
			data: data.map((h) => toPublic(h, request)),
			meta,
			byKind,
		});
	};

	getById = async (
		request: FastifyRequest<{ Params: HandoffParams }>,
		reply: FastifyReply,
	) =>
		reply.send(
			toPublic(await this.service.getById(request.params.id), request),
		);

	update = async (
		request: FastifyRequest<{ Params: HandoffParams; Body: UpdateHandoffBody }>,
		reply: FastifyReply,
	) =>
		reply.send(
			toPublic(
				await this.service.update(
					request.params.id,
					request.body,
					uidOf(request),
				),
				request,
			),
		);
}
