import type { FastifyReply, FastifyRequest } from "fastify";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import { clientIp } from "@/infra/plugins/internal-key.js";
import type { IFaqDraftsService } from "@/modules/faq-drafts/interfaces/faq-drafts.service.interface.js";
import type {
	CreateFaqDraftBody,
	FaqDraftParams,
	PublishFaqDraftsBody,
	UpdateFaqDraftBody,
} from "@/modules/faq-drafts/schemas/index.js";

export class FaqDraftsController {
	private service: IFaqDraftsService;
	constructor({ faqDraftsService }: { faqDraftsService: IFaqDraftsService }) {
		this.service = faqDraftsService;
	}

	list = async (_request: FastifyRequest, reply: FastifyReply) =>
		reply.send({ data: await this.service.list() });

	create = async (
		request: FastifyRequest<{ Body: CreateFaqDraftBody }>,
		reply: FastifyReply,
	) =>
		reply
			.status(201)
			.send(await this.service.create(request.body, uidOf(request)));

	update = async (
		request: FastifyRequest<{
			Params: FaqDraftParams;
			Body: UpdateFaqDraftBody;
		}>,
		reply: FastifyReply,
	) =>
		reply.send(
			await this.service.update(
				request.params.id,
				request.body,
				uidOf(request),
			),
		);

	publish = async (
		request: FastifyRequest<{ Body: PublishFaqDraftsBody }>,
		reply: FastifyReply,
	) =>
		reply
			.status(201)
			.send(
				await this.service.publish(
					request.body.ids,
					uidOf(request),
					clientIp(request),
				),
			);
}
