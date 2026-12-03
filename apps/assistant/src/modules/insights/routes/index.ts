import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { env } from "@/core/config/env.js";
import { container } from "@/core/di/container.js";
import { UnauthorizedError } from "@/core/errors/index.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";
import { limit } from "@/infra/plugins/rate-limit.js";
import type { InsightsController } from "@/modules/insights/controllers/insights.controller.js";
import {
	DateQuerySchema,
	GraphResponseSchema,
	ItemParamsSchema,
	ItemResponseSchema,
	TraceBodySchema,
	TraceResponseSchema,
	VectorMapResponseSchema,
} from "@/modules/insights/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

/**
 * Tela "Como a Lina busca". GET /graph e /vectors/map são públicos (base fictícia, sem custo de
 * IA, calculados uma vez por coleção) e ficam no limite global (por uid logado ou IP); com
 * x-internal-key e x-client-ip, o IP é o do visitante. O trace gasta um embedding: exige a chave e tem
 * limite próprio, como /speech.
 */
export async function insightsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller =
		container.resolve<InsightsController>("insightsController");
	const errors = { 404: ErrorResponseSchema, 503: ErrorResponseSchema };

	fastify.get(
		"/graph",
		{
			schema: {
				tags: ["Insights"],
				summary: "Grafo do corpus ativo, com a vigência na data",
				description:
					"Nós (documento, versão, item, conceito) e arestas do grafo da coleção ativa, sem o texto dos itens. `vigente` na `date` (padrão: hoje em São Paulo).",
				querystring: DateQuerySchema,
				response: { 200: GraphResponseSchema, ...errors },
			},
		},
		controller.graph,
	);

	fastify.get(
		"/graph/item/:id",
		{
			schema: {
				tags: ["Insights"],
				summary: "Texto de um item, quem ele cita e quem o cita",
				params: ItemParamsSchema,
				querystring: DateQuerySchema,
				response: { 200: ItemResponseSchema, ...errors },
			},
		},
		controller.item,
	);

	fastify.get(
		"/vectors/map",
		{
			schema: {
				tags: ["Insights"],
				summary: "Projeção 2D (PCA) dos vetores dos trechos da coleção ativa",
				description:
					"Um ponto por trecho, x e y em [-1, 1]. Determinística; recalcula quando a coleção muda.",
				response: { 200: VectorMapResponseSchema, ...errors },
			},
		},
		controller.vectorMap,
	);

	const traceLimit = fastify.rateLimit(limit(env.ASK_RATE_LIMIT_MAX, "trace"));

	fastify.post(
		"/retrieval/trace",
		{
			config: { rateLimit: false },
			onRequest: [
				async (request) => {
					if (!hasInternalKey(request))
						throw new UnauthorizedError("Invalid internal key");
				},
				traceLimit,
			],
			schema: {
				tags: ["Insights"],
				summary:
					"Só a recuperação de uma pergunta (uso interno, x-internal-key)",
				description:
					"Menções, ranking do grafo, busca vetorial e fusão, exatamente como o POST /question faria, sem chamar o modelo de chat e sem gravar. Gasta 1 embedding. `conversationId` é ignorado (a reescrita chamaria o chat): mande a `rewrittenQuestion`.",
				body: TraceBodySchema,
				response: {
					200: TraceResponseSchema,
					400: ErrorResponseSchema,
					401: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.trace,
	);
}
