import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { env } from "@/core/config/env.js";
import { container } from "@/core/di/container.js";
import { UnauthorizedError } from "@/core/errors/index.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";
import { limit } from "@/infra/plugins/rate-limit.js";
import type { SpeechController } from "@/modules/speech/controllers/speech.controller.js";
import { SpeechBodySchema } from "@/modules/speech/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

export async function speechRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<SpeechController>("speechController");

	// Cada leitura gasta cota da NVIDIA: limite por usuário logado ou visitante (x-client-ip assinado pelo web)
	const speechLimit = fastify.rateLimit(
		limit(env.SPEECH_RATE_LIMIT_MAX, "speech"),
	);

	fastify.post(
		"/speech",
		{
			config: { rateLimit: false },
			// Chave antes da validação e do limite: ninguém de fora faz a Lina falar
			onRequest: [
				async (request) => {
					if (!hasInternalKey(request))
						throw new UnauthorizedError("Invalid internal key");
				},
				speechLimit,
			],
			schema: {
				tags: ["Speech"],
				summary:
					"Lê em voz alta uma resposta da Lina (uso interno, x-internal-key)",
				description:
					"Só o servidor do web chama, com o texto de uma interação já gravada na API (nunca texto do navegador). Devolve `audio/wav` (PCM s16le mono 22050 Hz, voz Magpie Isabela). Sem `NVIDIA_API_KEY` ou com falha da NVIDIA: 503.",
				body: SpeechBodySchema,
				response: {
					400: ErrorResponseSchema,
					401: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.synthesize,
	);
}
