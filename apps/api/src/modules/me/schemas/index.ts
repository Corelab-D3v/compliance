import { z } from "zod";
import { AttachmentExtractionSchema } from "@/modules/attachments/schemas/index.js";
import { HandoffStatusSchema } from "@/modules/handoffs/schemas/index.js";
import { InteractionSchema } from "@/modules/interactions/schemas/index.js";
import { DateTimeSchema, UuidSchema } from "@/shared/schemas/common.js";

/** Tudo o que a API guarda ligado ao uid (LGPD, direito de acesso). O e-mail fica no Firebase. */
export const MeExportSchema = z.object({
	uid: z.string(),
	exportedAt: DateTimeSchema,
	/** As perguntas, respostas e fontes, com o IP completo (é o dado do próprio titular). */
	interactions: z.array(InteractionSchema),
	/** Encaminhamentos abertos a partir dessas perguntas. */
	handoffs: z.array(
		z.object({
			id: UuidSchema,
			interactionId: UuidSchema,
			status: HandoffStatusSchema,
			resolution: z.string().nullable(),
			resolvedAt: DateTimeSchema.nullable(),
			createdAt: DateTimeSchema,
		}),
	),
	/** Arquivos das conversas e dos encaminhamentos dele (metadados e o que a Lina leu; o conteúdo fica no R2). */
	files: z.array(
		z.object({
			id: UuidSchema,
			conversationId: UuidSchema.nullable(),
			handoffId: UuidSchema.nullable(),
			filename: z.string(),
			mime: z.string(),
			sizeBytes: z.number().int(),
			extraction: AttachmentExtractionSchema.nullable(),
			createdAt: DateTimeSchema,
		}),
	),
});

export const MeDeletedSchema = z.object({
	/** Perguntas apagadas (os encaminhamentos delas vão junto). */
	interactions: z.number().int(),
	/** Arquivos apagados do R2 e do banco. */
	files: z.number().int(),
});

export type MeExport = z.infer<typeof MeExportSchema>;
export type MeDeleted = z.infer<typeof MeDeletedSchema>;
