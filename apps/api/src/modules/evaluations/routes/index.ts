import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { EvaluationsController } from "@/modules/evaluations/controllers/evaluations.controller.js";
import {
	CreateEvaluationBodySchema,
	EvaluationParamsSchema,
	EvaluationSchema,
	ListEvaluationsQuerySchema,
	PaginatedEvaluationsSchema,
} from "@/modules/evaluations/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Só o script de avaliação grava (chave interna); as leituras são abertas, como o resto da API.
export async function evaluationsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<EvaluationsController>(
		"evaluationsController",
	);

	fastify.post(
		"",
		{
			config: { rateLimit: false },
			preValidation: requireInternalKey,
			// Relatório completo até 2 MB; acima disso o Fastify responde 413
			bodyLimit: 2 * 1024 * 1024,
			schema: {
				tags: ["Evaluations"],
				summary: "Registra uma rodada da avaliação (uso interno)",
				description:
					"Chamado pelo `npm run eval` do assistente. O resumo é validado; o relatório completo (`report`) vai para o R2 como veio. Exige o header x-internal-key.",
				body: CreateEvaluationBodySchema,
				response: {
					201: EvaluationSchema,
					401: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.create,
	);

	fastify.get(
		"",
		{
			schema: {
				tags: ["Evaluations"],
				summary: "Histórico das avaliações (mais recentes primeiro)",
				querystring: ListEvaluationsQuerySchema,
				response: { 200: PaginatedEvaluationsSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/latest",
		{
			schema: {
				tags: ["Evaluations"],
				summary: "Última avaliação",
				response: { 200: EvaluationSchema, 404: ErrorResponseSchema },
			},
		},
		controller.latest,
	);

	fastify.get(
		"/:id/report",
		{
			schema: {
				tags: ["Evaluations"],
				summary:
					"Redireciona para o relatório completo em JSON (link de 5 minutos)",
				params: EvaluationParamsSchema,
			},
		},
		controller.report,
	);
}
