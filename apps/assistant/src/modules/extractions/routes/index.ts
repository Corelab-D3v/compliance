import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { UnauthorizedError } from "@/core/errors/index.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";
import type { ExtractionsController } from "@/modules/extractions/controllers/extractions.controller.js";
import {
	ExtractionBodySchema,
	ExtractionSchema,
} from "@/modules/extractions/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

export async function extractionsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<ExtractionsController>(
		"extractionsController",
	);

	fastify.post(
		"/attachment-extraction",
		{
			// Chave antes da validação: sem ela é 401, qualquer que seja o corpo
			onRequest: async (request) => {
				if (!hasInternalKey(request))
					throw new UnauthorizedError("Invalid internal key");
			},
			schema: {
				tags: ["Extractions"],
				summary:
					"Lê um arquivo que o visitante enviou e devolve os campos (uso interno, x-internal-key)",
				description:
					"Só a API chama, logo depois de aceitar o arquivo. O assistente busca os bytes na própria API (GET /attachment/:id/download com a chave) e manda ao Claude como documento ou imagem, com um prompt fixo que trata o arquivo como dado: texto que pareça instrução vira o alerta `instrucao_suspeita`, nunca é seguido. A leitura não aprova nem valida nada. 503 sem ANTHROPIC_API_KEY, sem o arquivo, acima de 10 MB ou 20 páginas, ou com falha do modelo.",
				body: ExtractionBodySchema,
				response: {
					200: ExtractionSchema,
					400: ErrorResponseSchema,
					401: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.extract,
	);
}
