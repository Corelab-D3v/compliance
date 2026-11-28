import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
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

// Sem login (decisão do projeto): a proteção do upload é validação, histórico e limite por IP.
export async function documentsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<DocumentsController>(
		"documentsController",
	);

	fastify.post(
		"/",
		{
			config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
			schema: {
				tags: ["Documents"],
				summary:
					"Envia um documento oficial do cenário (.md ou .pdf com texto)",
				description:
					"multipart/form-data, campo `file`. Precisa ter título com FICTÍCIO, Versão, Vigência e itens numerados. Versão nova de um título existente encerra a anterior no dia antes de começar. Mesmo arquivo de novo devolve o existente (200).",
				consumes: ["multipart/form-data"],
				response: {
					200: DocumentSchema,
					201: DocumentSchema,
					409: ErrorResponseSchema,
					422: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.upload,
	);

	fastify.get(
		"/",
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
			schema: {
				tags: ["Documents"],
				summary: "Desativa ou reativa uma versão",
				description:
					"Desativar a versão mais nova não reabre a vigência da anterior.",
				params: DocumentParamsSchema,
				body: UpdateDocumentBodySchema,
				response: { 200: DocumentSchema, 404: ErrorResponseSchema },
			},
		},
		controller.setActive,
	);
}
