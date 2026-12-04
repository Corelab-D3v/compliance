import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { EvaluationsController } from "@/modules/evaluations/controllers/evaluations.controller.js";
import {
	CompareOptionsSchema,
	CompareQuerySchema,
	ComparisonSchema,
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
		"/compare",
		{
			schema: {
				tags: ["Evaluations"],
				summary: "Compara 2 a 4 rodadas lado a lado",
				description:
					"`ids` = 2 a 4 uuids separados por vírgula (sem repetir), na ordem das colunas; 404 se algum não existe. Sem `ids`: a rodada mais recente de cada modo (modo = `promptVersion` + `chatModel`), até 4, da mais nova para a mais antiga. Casos por pergunta vêm do relatório no R2: pergunta ausente numa rodada é `null` naquela coluna; `differs` compara o `pass` só entre as rodadas que têm a pergunta, e essas vêm primeiro.",
				querystring: CompareQuerySchema,
				response: {
					200: ComparisonSchema,
					400: ErrorResponseSchema,
					404: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.compare,
	);

	fastify.get(
		"/compare/options",
		{
			schema: {
				tags: ["Evaluations"],
				summary: "Opções do seletor de comparação",
				description:
					"A rodada mais recente de cada modo (`promptVersion` + `chatModel`), da que mais acertou para a que menos, para montar o <select> de `GET /evaluation/compare?ids=a,b`. `questionSet` igual = mesma prova; rodada sem relatório tem `questionSet` null e `questionCount` do resumo.",
				response: {
					200: CompareOptionsSchema,
					404: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.compareOptions,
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
