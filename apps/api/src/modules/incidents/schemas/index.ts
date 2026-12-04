import { z } from "zod";
import { checkDateRange, DateRangeShape } from "@/shared/date-range.js";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";
import { SearchQuerySchema } from "@/shared/search.js";

export const IncidentStatusSchema = z.enum([
	"open",
	"acknowledged",
	"resolved",
]);

export const IncidentSchema = z.object({
	id: UuidSchema,
	createdAt: DateTimeSchema,
	rule: z.enum([
		"varredura",
		"forca_bruta",
		"abuso",
		"ataque_assistente",
		"upload_suspeito",
	]),
	ip: z.string(),
	eventCount: z.number().int(),
	windowStart: DateTimeSchema,
	windowEnd: DateTimeSchema,
	/** Amostra dos eventos (dado vindo de quem atacou: path é texto livre). */
	sample: z.array(
		z.object({
			createdAt: z.string(),
			type: z.string(),
			method: z.string().nullable(),
			path: z.string().nullable(),
			status: z.number().int().nullable(),
		}),
	),
	summary: z.string(),
	whereToLook: z.string(),
	immediateAction: z.string(),
	aiGenerated: z.boolean(),
	status: IncidentStatusSchema,
	emailedAt: DateTimeSchema.nullable(),
});

export const IncidentParamsSchema = z.object({ id: UuidSchema });

export const ListIncidentsQuerySchema = PaginationQuerySchema.extend({
	/** Busca por texto, sem acento nem maiúscula (cada palavra em algum campo). */
	q: SearchQuerySchema,
	status: IncidentStatusSchema.optional(),
	...DateRangeShape,
}).superRefine(checkDateRange);

export const UpdateIncidentBodySchema = z.object({
	status: IncidentStatusSchema,
});

export const PaginatedIncidentsSchema = PaginatedResponse(IncidentSchema);

export type IncidentParams = z.infer<typeof IncidentParamsSchema>;
export type ListIncidentsQuery = z.infer<typeof ListIncidentsQuerySchema>;
export type UpdateIncidentBody = z.infer<typeof UpdateIncidentBodySchema>;
