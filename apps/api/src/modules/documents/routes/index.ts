import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireAdmin } from "@/infra/plugins/auth.plugin.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { DocumentsController } from "@/modules/documents/controllers/documents.controller.js";
import {
	CorpusSchema,
	DocumentDetailSchema,
	DocumentParamsSchema,
	DocumentSchema,
	ListDocumentsQuerySchema,
	PaginatedDocumentsSchema,
	UpdateDocumentBodySchema,
} from "@/modules/documents/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Leitura pública; escrita no corpus exige a chave interna (só o servidor do site) e login de admin.
export async function documentsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<DocumentsController>(
		"documentsController",
	);

	fastify.post(
		"",
		{
			config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
			// Antes do handler: sem chave e admin, o multipart nem é lido.
			preValidation: [requireInternalKey, requireAdmin],
			schema: {
				tags: ["Documents"],
				summary:
					"Envia um documento oficial do cenário (.md ou .pdf com texto)",
				description:
					"multipart/form-data, campo `file`. Precisa ter título com FICTÍCIO, Versão, Vigência e itens numerados. Versão nova de um título existente encerra a anterior no dia antes de começar. Mesmo arquivo de novo devolve o existente (200). Exige o header x-internal-key. Exige login de admin (Authorization: Bearer <ID token do Firebase> com a custom claim): 401 sem token válido, 403 sem a claim, 503 com o login desligado.",
				consumes: ["multipart/form-data"],
				response: {
					200: DocumentSchema,
					201: DocumentSchema,
					401: ErrorResponseSchema,
					403: ErrorResponseSchema,
					409: ErrorResponseSchema,
					422: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.upload,
	);

	fastify.get(
		"",
		{
			schema: {
				tags: ["Documents"],
				summary: "Lista as versões (mais novas primeiro)",
				querystring: ListDocumentsQuerySchema,
				response: { 200: PaginatedDocumentsSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/corpus",
		{
			schema: {
				tags: ["Documents"],
				summary: "Documentos ativos com texto, para o assistente indexar",
				response: { 200: CorpusSchema },
			},
		},
		controller.corpus,
	);

	fastify.get(
		"/:id",
		{
			schema: {
				tags: ["Documents"],
				summary: "Detalhe de uma versão, com o texto",
				params: DocumentParamsSchema,
				response: { 200: DocumentDetailSchema, 404: ErrorResponseSchema },
			},
		},
		controller.getById,
	);

	fastify.get(
		"/:id/download",
		{
			schema: {
				tags: ["Documents"],
				summary: "Redireciona para o arquivo original (link de 5 minutos)",
				params: DocumentParamsSchema,
			},
		},
		controller.download,
	);

	fastify.patch(
		"/:id",
		{
			preValidation: [requireInternalKey, requireAdmin],
			schema: {
				tags: ["Documents"],
				summary: "Desativa ou reativa uma versão",
				description:
					"Desativar a versão mais nova não reabre a vigência da anterior. Exige o header x-internal-key. Exige login de admin (Authorization: Bearer <ID token do Firebase> com a custom claim): 401 sem token válido, 403 sem a claim, 503 com o login desligado.",
				params: DocumentParamsSchema,
				body: UpdateDocumentBodySchema,
				response: {
					200: DocumentSchema,
					401: ErrorResponseSchema,
					403: ErrorResponseSchema,
					404: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.setActive,
	);
}
