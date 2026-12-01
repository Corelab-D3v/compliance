import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { env } from "@/core/config/env.js";
import { container } from "@/core/di/container.js";
import { clientIp } from "@/infra/http/client-ip.js";
import type { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import {
	AskBodySchema,
	AskResponseSchema,
} from "@/modules/questions/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

export async function questionsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<QuestionsController>(
		"questionsController",
	);

	// Cada pergunta gasta cota da NVIDIA: limite próprio, mais apertado que o global, e um contador
	// só para as duas rotas (com `config.rateLimit` cada rota teria o seu e a cota dobraria)
	const askLimit = fastify.rateLimit({
		max: env.ASK_RATE_LIMIT_MAX,
		timeWindow: "1 minute",
		keyGenerator: clientIp,
	});
	const config = { rateLimit: false as const };

	fastify.post(
		"",
		{
			config,
			onRequest: askLimit,
			schema: {
				tags: ["Questions"],
				summary: "Pergunta ao assistente",
				description:
					"Responde só com os documentos vigentes na data de referência (padrão: hoje em São Paulo), citando o item. Sem evidência, encaminha para um humano. Com `conversationId`, usa as últimas trocas da conversa só para completar a pergunta. Cota da IA esgotada: 503 com a mensagem para a pessoa (não grava nem encaminha).",
				body: AskBodySchema,
				response: {
					200: AskResponseSchema,
					400: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.ask,
	);

	fastify.post(
		"/stream",
		{
			config,
			onRequest: askLimit,
			schema: {
				tags: ["Questions"],
				summary: "Pergunta ao assistente, com as etapas em tempo real (SSE)",
				description:
					"Mesmo corpo e mesmas garantias de `POST /question`. Responde `text/event-stream`, nesta ordem: `rewrite` ({rewrittenQuestion}, só se a continuação foi reescrita), `retrieval` ({hits: [{label, document, version, item, excerpt, score}]}, os candidatos vigentes que vão ao modelo; ausente quando abstém sem busca) e um único `answer` (o mesmo JSON de `POST /question`) ou `error` ({message}; com a cota da IA esgotada, a mensagem de “tente de novo”, sem gravar nem encaminhar). Nenhum texto do modelo sai antes de `answer`. Comentários `: ping` a cada 10 s mantêm a conexão viva.",
				body: AskBodySchema,
				response: { 400: ErrorResponseSchema },
			},
		},
		controller.askStream,
	);
}
