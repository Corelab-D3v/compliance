import { z } from "zod";
import { DateTimeSchema, UuidSchema } from "@/shared/schemas/common.js";

export const AttachmentSchema = z.object({
	id: UuidSchema,
	// Exatamente um dos dois: anexo do encaminhamento (analista) ou arquivo da conversa (visitante)
	handoffId: UuidSchema.nullable(),
	conversationId: UuidSchema.nullable(),
	filename: z.string(),
	mime: z.string(),
	sizeBytes: z.number().int(),
	createdAt: DateTimeSchema,
});

export const AttachmentListSchema = z.object({
	data: z.array(AttachmentSchema),
});

export const EndConversationSchema = z.object({
	deleted: z.number().int(),
	keptForHandoff: z.number().int(),
	pending: z.number().int(),
});

export const AttachmentParamsSchema = z.object({ id: UuidSchema });

export type AttachmentParams = z.infer<typeof AttachmentParamsSchema>;
