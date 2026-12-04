import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireAdmin } from "@/infra/plugins/auth.plugin.js";
import { requireInternalKey } from "@/infra/plugins/internal-key.js";
import type { AttachmentsController } from "@/modules/attachments/controllers/attachments.controller.js";
import {
	AttachmentListSchema,
	AttachmentParamsSchema,
	AttachmentSchema,
	EndConversationSchema,
} from "@/modules/attachments/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Registrado sem prefixo: as rotas ficam sob /handoff/:id, /conversation/:id e /attachment/:id
export async function attachmentsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<AttachmentsController>(
		"attachmentsController",
	);

	fastify.post(
		"/handoff/:id/attachment",
		{
			config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
			// Ação da equipe; antes do handler, então sem admin o multipart nem é lido
			preValidation: requireAdmin,
			schema: {
				tags: ["Attachments"],
				summary: "Anexa uma imagem (PNG, JPG, WebP) ou PDF ao encaminhamento",
				description:
					"multipart/form-data, campo `file`. Imagem até 5 MB (gravada regravada, sem metadados), PDF até 10 MB e sem script, ação automática, arquivo embutido ou mídia. Exige login de admin (Authorization: Bearer <ID token do Firebase> com a custom claim): 401 sem token válido, 403 sem a claim, 503 com o login desligado.",
				consumes: ["multipart/form-data"],
				params: AttachmentParamsSchema,
				response: {
					201: AttachmentSchema,
					401: ErrorResponseSchema,
					403: ErrorResponseSchema,
					404: ErrorResponseSchema,
					422: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.upload,
	);

	fastify.post(
		"/conversation/:id/attachment",
		{
			config: { rateLimit: { max: 5, timeWindow: "1 minute" } },
			// Chave antes do handler: sem ela o multipart nem é lido
			preValidation: requireInternalKey,
			schema: {
				tags: ["Attachments"],
				summary: "Visitante envia imagem (PNG, JPG, WebP) ou PDF na conversa",
				description:
					"multipart/form-data, campo `file`. Mesmas regras do anexo de encaminhamento (imagem até 5 MB regravada, PDF até 10 MB e sem conteúdo ativo), até 5 arquivos por conversa. Exige x-internal-key (só o servidor do site chama, repassando o IP do visitante em x-client-ip). Depois de aceito, o assistente lê o arquivo em segundo plano (Claude, como dado: nunca aprova nem valida) e o resultado vai para `extraction` (pendente → lido, ilegivel ou indisponivel); a Lina usa o que foi lido na resposta e a equipe vê no encaminhamento. Apagado quando a conversa é encerrada (ou fica inativa), salvo encaminhamento aberto. Aceita conversa ainda sem trocas (o site cria o id ao abrir o chat). 409 `CONVERSATION_ENDED` ou `ATTACHMENT_LIMIT`.",
				consumes: ["multipart/form-data"],
				params: AttachmentParamsSchema,
				response: {
					201: AttachmentSchema,
					401: ErrorResponseSchema,
					409: ErrorResponseSchema,
					422: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.uploadToConversation,
	);

	fastify.post(
		"/conversation/:id/end",
		{
			preValidation: requireInternalKey,
			schema: {
				tags: ["Attachments"],
				summary: "Encerra a conversa e exclui os arquivos do visitante",
				description:
					"Idempotente. Apaga os arquivos do R2 e do banco; com encaminhamento aberto eles ficam (`keptForHandoff`) até o encaminhamento ser resolvido. `deletedFiles`/`keptFiles`: os nomes, para o aviso do chat. `pending`: falhou no R2, a faxina tenta de novo. Vale também para conversa sem trocas (só arquivos, ou nada). Depois de encerrada, a conversa não aceita arquivo. Exige x-internal-key.",
				params: AttachmentParamsSchema,
				response: {
					200: EndConversationSchema,
					401: ErrorResponseSchema,
				},
			},
		},
		controller.endConversation,
	);

	fastify.get(
		"/handoff/:id/attachment",
		{
			schema: {
				tags: ["Attachments"],
				summary:
					"Anexos do encaminhamento (mais antigos primeiro); com x-internal-key, também os arquivos que o visitante enviou na conversa",
				params: AttachmentParamsSchema,
				response: { 200: AttachmentListSchema, 404: ErrorResponseSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/attachment/:id/download",
		{
			schema: {
				tags: ["Attachments"],
				summary: "Redireciona para o arquivo (link de 5 minutos)",
				description:
					"Arquivo enviado pelo visitante só com x-internal-key; sem ela é 404.",
				params: AttachmentParamsSchema,
			},
		},
		controller.download,
	);
}
