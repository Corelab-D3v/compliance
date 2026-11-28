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
	PaginatedInteractionsSchema,
} from "@/modules/interactions/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Leituras públicas: o edital proíbe login na demo e a banca precisa ver o registro.
export async function interactionsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<InteractionsController>(
		"interactionsController",
	);

	fastify.post(
		"/",
		{
			// Só o assistente grava (x-internal-key). Todo tráfego vem do IP dele, então sem rate limit por IP.
			config: { isPublic: true, rateLimit: false },
			preHandler: requireInternalKey,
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
		"/",
		{
			config: { isPublic: true },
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
		"/:id",
		{
			config: { isPublic: true },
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
