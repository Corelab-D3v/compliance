import { z } from "zod";
import { DateTimeSchema, UuidSchema } from "@/shared/schemas/common.js";

export const AttachmentSchema = z.object({
	id: UuidSchema,
	handoffId: UuidSchema,
	filename: z.string(),
	mime: z.string(),
	sizeBytes: z.number().int(),
	createdAt: DateTimeSchema,
});

export const AttachmentListSchema = z.object({
	data: z.array(AttachmentSchema),
});

export const AttachmentParamsSchema = z.object({ id: UuidSchema });

export type AttachmentParams = z.infer<typeof AttachmentParamsSchema>;
