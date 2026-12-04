import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { InteractionsController } from "@/modules/interactions/controllers/interactions.controller.js";
import {
	CreatedInteractionSchema,
	CreateInteractionBodySchema,
	InteractionParamsSchema,
	InteractionSchema,
	ListInteractionsQuerySchema,
	MetricsQuerySchema,
	MetricsSchema,
	PaginatedInteractionsSchema,
	StatsQuerySchema,
	StatsSchema,
} from "@/modules/interactions/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Sem login: a API é aberta (decisão do projeto). Só a gravação exige a chave interna.
export async function interactionsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<InteractionsController>(
		"interactionsController",
	);

	fastify.post(
		"",
		{
			// Só o assistente grava (x-internal-key). Todo tráfego vem do IP dele, então sem rate limit por IP.
			config: { rateLimit: false },
			preValidation: requireInternalKey,
			schema: {
				tags: ["Interactions"],
				summary: "Registra uma resposta do assistente (uso interno)",
				description:
					"Chamado pelo assistente a cada resposta. Quando a ação é abster_e_encaminhar, abre um handoff na mesma transação. Exige o header x-internal-key.",
				body: CreateInteractionBodySchema,
				response: {
					201: CreatedInteractionSchema,
					401: ErrorResponseSchema,
				},
			},
		},
		controller.create,
	);

	fastify.get(
		"",
		{
			schema: {
				tags: ["Interactions"],
				summary: "Lista respostas registradas (mais recentes primeiro)",
				querystring: ListInteractionsQuerySchema,
				response: { 200: PaginatedInteractionsSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/stats",
		{
			schema: {
				tags: ["Interactions"],
				summary: "Totais por ação, taxa de abstenção e fila",
				description:
					"Período opcional (from/to inclusivos, AAAA-MM-DD) sobre a data da resposta. A fila é o estado atual.",
				querystring: StatsQuerySchema,
				response: { 200: StatsSchema },
			},
		},
		controller.stats,
	);

	fastify.get(
		"/metrics",
		{
			schema: {
				tags: ["Interactions"],
				summary:
					"Série por dia/semana, tempo de resposta, modelos e o que mais vai para a equipe",
				description:
					"Só agregados. Período from/to inclusivo (AAAA-MM-DD, dias em America/Sao_Paulo; padrão: 8 semanas ou 30 dias até hoje; no máximo 366 dias). A conversa social fica à parte: fora do total, da taxa de abstenção e dos percentis. topHandoffs agrupa as perguntas encaminhadas sem acento/caixa, com e-mail e CPF mascarados.",
				querystring: MetricsQuerySchema,
				response: { 200: MetricsSchema, 400: ErrorResponseSchema },
			},
		},
		controller.metrics,
	);

	fastify.get(
		"/:id",
		{
			schema: {
				tags: ["Interactions"],
				summary: "Detalhe de uma resposta registrada",
				params: InteractionParamsSchema,
				response: { 200: InteractionSchema, 404: ErrorResponseSchema },
			},
		},
		controller.getById,
	);
}
