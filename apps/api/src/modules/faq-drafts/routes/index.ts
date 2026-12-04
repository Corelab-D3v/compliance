import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireAdmin } from "@/infra/plugins/auth.plugin.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { FaqDraftsController } from "@/modules/faq-drafts/controllers/faq-drafts.controller.js";
import {
	CreateFaqDraftBodySchema,
	FaqDraftListSchema,
	FaqDraftParamsSchema,
	FaqDraftSchema,
	PublishFaqDraftsBodySchema,
	PublishResultSchema,
	UpdateFaqDraftBodySchema,
} from "@/modules/faq-drafts/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

const ADMIN_NOTE =
	"Exige login de admin (Authorization: Bearer <ID token do Firebase> com a custom claim): 401 sem token válido, 403 sem a claim, 503 com o login desligado.";
const denied = {
	401: ErrorResponseSchema,
	403: ErrorResponseSchema,
	503: ErrorResponseSchema,
};

// Leitura pública (modo leitura da área da equipe); escrita só de admin. Nada aqui entra no corpus
// até a publicação, que é um upload normal de versão nova do FAQ.
export async function faqDraftsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<FaqDraftsController>(
		"faqDraftsController",
	);

	fastify.get(
		"",
		{
			schema: {
				tags: ["FAQ drafts"],
				summary:
					"Rascunhos do FAQ (mais novos primeiro), com aviso de dado pessoal",
				response: { 200: FaqDraftListSchema },
			},
		},
		controller.list,
	);

	fastify.post(
		"",
		{
			preValidation: requireAdmin,
			schema: {
				tags: ["FAQ drafts"],
				summary:
					"Propõe um item ao FAQ (fica em rascunho, fora da base oficial)",
				description: ADMIN_NOTE,
				body: CreateFaqDraftBodySchema,
				response: { 201: FaqDraftSchema, 404: ErrorResponseSchema, ...denied },
			},
		},
		controller.create,
	);

	fastify.patch(
		"/:id",
		{
			preValidation: requireAdmin,
			schema: {
				tags: ["FAQ drafts"],
				summary: "Edita ou descarta um rascunho",
				description: `Só rascunho muda: aprovado ou descartado devolve 409. ${ADMIN_NOTE}`,
				params: FaqDraftParamsSchema,
				body: UpdateFaqDraftBodySchema,
				response: {
					200: FaqDraftSchema,
					404: ErrorResponseSchema,
					409: ErrorResponseSchema,
					...denied,
				},
			},
		},
		controller.update,
	);

	fastify.post(
		"/publish",
		{
			config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
			preValidation: [requireInternalKey, requireAdmin],
			schema: {
				tags: ["FAQ drafts"],
				summary: "Aprova os rascunhos e publica uma versão nova do FAQ",
				description: `Junta os rascunhos ao FAQ ativo mais novo, numerados depois do último item, numa versão nova valendo a partir de hoje (a anterior é encerrada e a Lina reindexa). 409 se algum já foi decidido ou se o FAQ já ganhou versão hoje; 422 com dado pessoal ou texto que quebra a numeração. Exige o header x-internal-key. ${ADMIN_NOTE}`,
				body: PublishFaqDraftsBodySchema,
				response: {
					201: PublishResultSchema,
					404: ErrorResponseSchema,
					409: ErrorResponseSchema,
					422: ErrorResponseSchema,
					...denied,
				},
			},
		},
		controller.publish,
	);
}
