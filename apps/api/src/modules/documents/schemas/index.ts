import { z } from "zod";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";
import { SearchQuerySchema } from "@/shared/search.js";

export const DocumentSchema = z.object({
	id: UuidSchema,
	filename: z.string(),
	title: z.string(),
	version: z.string(),
	validFrom: z.iso.date(),
	/** null = vigência em aberto */
	validTo: z.iso.date().nullable(),
	format: z.enum(["md", "pdf"]),
	sizeBytes: z.number().int(),
	sha256: z.string(),
	active: z.boolean(),
	uploadedIp: z.string().nullable(),
	createdAt: DateTimeSchema,
	deactivatedAt: DateTimeSchema.nullable(),
});

export const DocumentDetailSchema = DocumentSchema.extend({ text: z.string() });

export const CorpusDocumentSchema = z.object({
	filename: z.string(),
	title: z.string(),
	version: z.string(),
	validFrom: z.iso.date(),
	validTo: z.iso.date().nullable(),
	text: z.string(),
});

export const CorpusSchema = z.object({ data: z.array(CorpusDocumentSchema) });

export const DocumentParamsSchema = z.object({ id: UuidSchema });

export const ListDocumentsQuerySchema = PaginationQuerySchema.extend({
	/** Busca por texto, sem acento nem maiúscula (cada palavra em algum campo). */
	q: SearchQuerySchema,
	active: z
		.enum(["true", "false"])
		.transform((v) => v === "true")
		.optional(),
});

export const UpdateDocumentBodySchema = z.object({ active: z.boolean() });

export const PaginatedDocumentsSchema = PaginatedResponse(DocumentSchema);

export type DocumentParams = z.infer<typeof DocumentParamsSchema>;
export type ListDocumentsQuery = z.infer<typeof ListDocumentsQuerySchema>;
export type UpdateDocumentBody = z.infer<typeof UpdateDocumentBodySchema>;
export type CorpusDocument = z.infer<typeof CorpusDocumentSchema>;
