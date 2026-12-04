import type { FastifyReply, FastifyRequest } from "fastify";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import type { IConversationsService } from "@/modules/conversations/interfaces/conversations.service.interface.js";
import type {
	ConversationParams,
	ListConversationsQuery,
	TeamRepliesQuery,
} from "@/modules/conversations/schemas/index.js";
import type { IMeService } from "@/modules/me/interfaces/me.service.interface.js";
import type {
	MemoryConsentParams,
	MemoryParams,
	MemorySettingBody,
} from "@/modules/me/schemas/index.js";
import { withMaskedClientIp as toPublic } from "@/shared/mask-ip.js";

/** Rotas da própria pessoa logada: tudo filtrado pelo uid do token, nunca por parâmetro. */
export class MeController {
	private conversations: IConversationsService;
	private service: IMeService;
	constructor({
		conversationsService,
		meService,
	}: {
		conversationsService: IConversationsService;
		meService: IMeService;
	}) {
		this.conversations = conversationsService;
		this.service = meService;
	}

	listConversations = async (
		request: FastifyRequest<{ Querystring: ListConversationsQuery }>,
		reply: FastifyReply,
	) => {
		const { data, meta } = await this.conversations.list(
			request.query,
			uidOf(request),
		);
		return reply.send({ data: data.map(toPublic), meta });
	};

	conversation = async (
		request: FastifyRequest<{ Params: ConversationParams }>,
		reply: FastifyReply,
	) => {
		const c = await this.conversations.getById(
			request.params.id,
			uidOf(request),
		);
		return reply.send({ ...c, turns: c.turns.map(toPublic) });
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
			await this.conversations.teamReplies(
				request.params.id,
				since ? new Date(since) : undefined,
				uidOf(request),
			),
		);
	};

	exportData = async (request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.exportData(uidOf(request)));

	remove = async (request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.deleteAll(uidOf(request)));

	memory = async (request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.memory(uidOf(request)));

	setMemory = async (
		request: FastifyRequest<{ Body: MemorySettingBody }>,
		reply: FastifyReply,
	) =>
		reply.send(
			await this.service.setMemory(uidOf(request), request.body.enabled),
		);

	deleteMemories = async (request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.deleteMemories(uidOf(request)));

	deleteMemory = async (
		request: FastifyRequest<{ Params: MemoryParams }>,
		reply: FastifyReply,
	) =>
		reply.send(
			await this.service.deleteMemory(uidOf(request), request.params.id),
		);

	/** Só o assistente (chave interna): o uid vem dele, que verificou o token. */
	memoryConsent = async (
		request: FastifyRequest<{ Params: MemoryConsentParams }>,
		reply: FastifyReply,
	) => reply.send(await this.service.memoryConsent(request.params.uid));
}
