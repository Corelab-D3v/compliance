import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import type { HandoffsController } from "@/modules/handoffs/controllers/handoffs.controller.js";
import {
	HandoffParamsSchema,
	HandoffSchema,
	ListHandoffsQuerySchema,
	PaginatedHandoffsSchema,
	UpdateHandoffBodySchema,
} from "@/modules/handoffs/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Públicas de propósito: o edital proíbe login na demo e a banca precisa testar o lado da pessoa de compliance.
// shortcut: qualquer um pode atualizar um handoff; quando houver login de analista, tirar o isPublic.
export async function handoffsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller =
		container.resolve<HandoffsController>("handoffsController");

	fastify.get(
		"/",
		{
			config: { isPublic: true },
			schema: {
				tags: ["Handoffs"],
				summary:
					"Fila de dúvidas encaminhadas a um humano (mais antigas primeiro)",
				querystring: ListHandoffsQuerySchema,
				response: { 200: PaginatedHandoffsSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/:id",
		{
			config: { isPublic: true },
			schema: {
				tags: ["Handoffs"],
				summary: "Detalhe de uma dúvida encaminhada",
				params: HandoffParamsSchema,
				response: { 200: HandoffSchema, 404: ErrorResponseSchema },
			},
		},
		controller.getById,
	);

	fastify.patch(
		"/:id",
		{
			config: { isPublic: true },
			schema: {
				tags: ["Handoffs"],
				summary: "Atualiza o atendimento (status e resposta dada)",
				description:
					"Para status resolved, a resolution é obrigatória; resolvedAt é preenchido automaticamente.",
				params: HandoffParamsSchema,
				body: UpdateHandoffBodySchema,
				response: {
					200: HandoffSchema,
					400: ErrorResponseSchema,
					404: ErrorResponseSchema,
				},
			},
		},
		controller.update,
	);
}
