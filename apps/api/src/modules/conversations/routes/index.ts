import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireAdmin } from "@/infra/plugins/auth.plugin.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { ConversationsController } from "@/modules/conversations/controllers/conversations.controller.js";
import {
	ConversationContextQuerySchema,
	ConversationContextSchema,
	ConversationParamsSchema,
	ConversationSchema,
	ListConversationsQuerySchema,
	PaginatedConversationsSchema,
	TeamRepliesQuerySchema,
	TeamRepliesSchema,
} from "@/modules/conversations/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Sem tabela própria: tudo vem de `interactions` agrupado por conversation_id.
// Leitura só com x-internal-key (assistente e servidor do site): perguntas e ids de visitantes não são públicos.
export async function conversationsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<ConversationsController>(
		"conversationsController",
	);

	fastify.get(
		"",
		{
			// Lista de TODOS os visitantes: só a equipe (admin), além da chave. O chat usa /me ou o id.
			preValidation: [requireInternalKey, requireAdmin],
			schema: {
				tags: ["Conversations"],
				summary: "Lista conversas (última atividade primeiro)",
				description:
					"Uma linha por conversa: início, última troca, número de trocas, primeira pergunta e IP mascarado da primeira troca. Exige o header x-internal-key e login de admin (401 sem chave ou token, 403 sem a claim).",
				querystring: ListConversationsQuerySchema,
				response: {
					200: PaginatedConversationsSchema,
					401: ErrorResponseSchema,
					403: ErrorResponseSchema,
				},
			},
		},
		controller.list,
	);

	fastify.get(
		"/:id",
		{
			preValidation: requireInternalKey,
			schema: {
				tags: ["Conversations"],
				summary: "Trocas de uma conversa em ordem cronológica",
				description: "Exige o header x-internal-key.",
				params: ConversationParamsSchema,
				response: {
					200: ConversationSchema,
					401: ErrorResponseSchema,
					404: ErrorResponseSchema,
				},
			},
		},
		controller.getById,
	);

	fastify.get(
		"/:id/team-reply",
		{
			preValidation: requireInternalKey,
			schema: {
				tags: ["Conversations"],
				summary:
					"Respostas da equipe na conversa (consulta leve do chat aberto)",
				description:
					"Mesmos itens de `teamReplies` em GET /conversation/:id, só os alterados desde `since` (inclusivo; sem ele, todos). `waiting` = encaminhamentos ainda abertos (0 → pare de consultar); `checkedAt` vai como `since` na próxima. Conversa sem trocas → lista vazia (não 404). Exige o header x-internal-key.",
				params: ConversationParamsSchema,
				querystring: TeamRepliesQuerySchema,
				response: { 200: TeamRepliesSchema, 401: ErrorResponseSchema },
			},
		},
		controller.teamReplies,
	);

	fastify.get(
		"/:id/context",
		{
			// Só o assistente lê (x-internal-key). Todo tráfego vem do IP dele, então sem rate limit por IP.
			config: { rateLimit: false },
			preValidation: requireInternalKey,
			schema: {
				tags: ["Conversations"],
				summary: "Contexto recente da conversa (uso interno)",
				description:
					"Com `replyTo`, a troca citada volta em `quoted` (sem janela de tempo) só se for desta conversa, do mesmo IP e não `manter_fontes`. Últimas 3 trocas dos últimos 30 minutos (ou com resposta da equipe nesse intervalo) feitas pelo IP `clientIp`, com `teamReply` quando o encaminhamento da troca foi resolvido (contexto, nunca fonte) (sem as `manter_fontes`), da mais antiga para a mais nova, com a resposta cortada em 500 caracteres. Sem `clientIp` ou sem trocas → { turns: [] }. Exige o header x-internal-key.",
				params: ConversationParamsSchema,
				querystring: ConversationContextQuerySchema,
				response: { 200: ConversationContextSchema, 401: ErrorResponseSchema },
			},
		},
		controller.context,
	);
}
