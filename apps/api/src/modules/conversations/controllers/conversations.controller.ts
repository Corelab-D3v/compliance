import type { FastifyReply, FastifyRequest } from "fastify";
import type { IConversationsService } from "@/modules/conversations/interfaces/conversations.service.interface.js";
import type {
	ConversationContextQuery,
	ConversationParams,
	ListConversationsQuery,
	TeamRepliesQuery,
} from "@/modules/conversations/schemas/index.js";
import { withMaskedClientIp as toPublic } from "@/shared/mask-ip.js";

export class ConversationsController {
	private service: IConversationsService;
	constructor({
		conversationsService,
	}: {
		conversationsService: IConversationsService;
	}) {
		this.service = conversationsService;
	}

	list = async (
		request: FastifyRequest<{ Querystring: ListConversationsQuery }>,
		reply: FastifyReply,
	) => {
		const { data, meta } = await this.service.list(request.query);
		return reply.send({ data: data.map(toPublic), meta });
	};

	getById = async (
		request: FastifyRequest<{ Params: ConversationParams }>,
		reply: FastifyReply,
	) => {
		const conversation = await this.service.getById(request.params.id);
		return reply.send({
			...conversation,
			turns: conversation.turns.map(toPublic),
		});
	};

	teamReplies = async (
		request: FastifyRequest<{
			Params: ConversationParams;
			Querystring: TeamRepliesQuery;
		}>,
		reply: FastifyReply,
	) => {
		const { since } = request.query;
		return reply.send(
			await this.service.teamReplies(
				request.params.id,
				since ? new Date(since) : undefined,
			),
		);
	};

	context = async (
		request: FastifyRequest<{
			Params: ConversationParams;
			Querystring: ConversationContextQuery;
		}>,
		reply: FastifyReply,
	) =>
		reply.send(
			await this.service.context(
				request.params.id,
				request.query.clientIp,
				request.query.replyTo,
			),
		);
}
