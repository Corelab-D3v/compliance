import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import type { AttachmentsController } from "@/modules/attachments/controllers/attachments.controller.js";
import {
	AttachmentListSchema,
	AttachmentParamsSchema,
	AttachmentSchema,
} from "@/modules/attachments/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Registrado sem prefixo: as rotas ficam sob /handoffs/:id e /attachments/:id
export async function attachmentsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<AttachmentsController>(
		"attachmentsController",
	);

	fastify.post(
		"/handoffs/:id/attachments",
		{
			config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
			schema: {
				tags: ["Attachments"],
				summary: "Anexa uma imagem (PNG, JPG, WebP) ou PDF ao encaminhamento",
				description:
					"multipart/form-data, campo `file`. Imagem até 5 MB (gravada regravada, sem metadados), PDF até 10 MB e sem script, ação automática, arquivo embutido ou mídia.",
				consumes: ["multipart/form-data"],
				params: AttachmentParamsSchema,
				response: {
					201: AttachmentSchema,
					404: ErrorResponseSchema,
					422: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.upload,
	);

	fastify.get(
		"/handoffs/:id/attachments",
		{
			schema: {
				tags: ["Attachments"],
				summary: "Anexos do encaminhamento (mais antigos primeiro)",
				params: AttachmentParamsSchema,
				response: { 200: AttachmentListSchema, 404: ErrorResponseSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/attachments/:id/download",
		{
			schema: {
				tags: ["Attachments"],
				summary: "Redireciona para o arquivo (link de 5 minutos)",
				params: AttachmentParamsSchema,
			},
		},
		controller.download,
	);
}
