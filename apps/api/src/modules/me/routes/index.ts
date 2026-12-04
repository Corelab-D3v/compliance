import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireUser } from "@/infra/plugins/auth.plugin.js";
import {
	ConversationParamsSchema,
	ConversationSchema,
	ListConversationsQuerySchema,
	PaginatedConversationsSchema,
	TeamRepliesQuerySchema,
	TeamRepliesSchema,
} from "@/modules/conversations/schemas/index.js";
import type { MeController } from "@/modules/me/controllers/me.controller.js";
import { MeDeletedSchema, MeExportSchema } from "@/modules/me/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

const AUTH =
	"Exige login (Authorization: Bearer <ID token do Firebase>): 401 sem token válido, 503 com o login desligado. Só os dados do uid do token.";
const errors = {
	401: ErrorResponseSchema,
	503: ErrorResponseSchema,
};

// Dados da própria pessoa logada (histórico em qualquer aparelho e direitos da LGPD)
export async function meRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<MeController>("meController");
	fastify.addHook("preHandler", requireUser);

	fastify.get(
		"/conversation",
		{
			schema: {
				tags: ["Me"],
				summary: "Minhas conversas (última atividade primeiro)",
				description: `Mesmo formato de GET /conversation, contando só as minhas trocas. ${AUTH}`,
				querystring: ListConversationsQuerySchema,
				response: { 200: PaginatedConversationsSchema, ...errors },
			},
		},
		controller.listConversations,
	);

	fastify.get(
		"/conversation/:id",
		{
			schema: {
				tags: ["Me"],
				summary: "Minhas trocas numa conversa, em ordem cronológica",
				description: `404 se não tenho trocas nela. ${AUTH}`,
				params: ConversationParamsSchema,
				response: {
					200: ConversationSchema,
					404: ErrorResponseSchema,
					...errors,
				},
			},
		},
		controller.conversation,
	);

	fastify.get(
		"/conversation/:id/team-reply",
		{
			schema: {
				tags: ["Me"],
				summary: "Respostas da equipe às minhas trocas numa conversa",
				description: `Mesmo formato de GET /conversation/:id/team-reply, só dos encaminhamentos das minhas trocas. ${AUTH}`,
				params: ConversationParamsSchema,
				querystring: TeamRepliesQuerySchema,
				response: { 200: TeamRepliesSchema, ...errors },
			},
		},
		controller.teamReplies,
	);

	fastify.get(
		"/export",
		{
			schema: {
				tags: ["Me"],
				summary: "Meus dados em JSON (LGPD, direito de acesso)",
				description: AUTH,
				response: { 200: MeExportSchema, ...errors },
			},
		},
		controller.exportData,
	);

	fastify.delete(
		"",
		{
			schema: {
				tags: ["Me"],
				summary: "Apaga meus dados (LGPD, direito de exclusão)",
				description: `Apaga minhas perguntas (com os encaminhamentos delas) e os arquivos das minhas conversas e encaminhamentos, no R2 e no banco. Idempotente. R2 fora → 503 sem apagar nada. A conta no Firebase (e-mail) o front apaga depois, pelo SDK. ${AUTH}`,
				response: { 200: MeDeletedSchema, ...errors },
			},
		},
		controller.remove,
	);
}
