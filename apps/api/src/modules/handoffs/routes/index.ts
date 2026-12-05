import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireAdmin } from "@/infra/plugins/auth.plugin.js";
import type { HandoffsController } from "@/modules/handoffs/controllers/handoffs.controller.js";
import {
	HandoffParamsSchema,
	HandoffSchema,
	ListHandoffsQuerySchema,
	PaginatedHandoffsSchema,
	UpdateHandoffBodySchema,
} from "@/modules/handoffs/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Leitura pública (a banca vê a fila sem login); mudar o atendimento é ação da equipe (admin).
export async function handoffsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller =
		container.resolve<HandoffsController>("handoffsController");

	fastify.get(
		"",
		{
			schema: {
				tags: ["Handoffs"],
				summary:
					"Fila de dúvidas encaminhadas a um humano (mais antigas primeiro)",
				description:
					"Filtros status, kind (motivo do encaminhamento), from/to e q. `byKind` conta por motivo com os mesmos filtros, sem o de kind.",
				querystring: ListHandoffsQuerySchema,
				response: { 200: PaginatedHandoffsSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/:id",
		{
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
			preValidation: requireAdmin,
			schema: {
				tags: ["Handoffs"],
				summary: "Atualiza o atendimento (status e resposta dada)",
				description:
					"Para status resolved, a resolution é obrigatória; resolvedAt é preenchido automaticamente. `decision` (aprovado, complementacao, recusado) é opcional e só vale com status resolved (400 senão); o autor é o resolvedBy. Reabrir limpa a decisão. Exige login de admin (Authorization: Bearer <ID token do Firebase> com a custom claim): 401 sem token válido, 403 sem a claim.",
				params: HandoffParamsSchema,
				body: UpdateHandoffBodySchema,
				response: {
					200: HandoffSchema,
					400: ErrorResponseSchema,
					401: ErrorResponseSchema,
					403: ErrorResponseSchema,
					404: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.update,
	);
}
