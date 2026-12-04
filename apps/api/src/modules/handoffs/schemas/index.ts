import { z } from "zod";
import { InteractionSchema } from "@/modules/interactions/schemas/index.js";
import { checkDateRange, DateRangeShape } from "@/shared/date-range.js";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";
import { SearchQuerySchema } from "@/shared/search.js";

export const HandoffStatusSchema = z.enum([
	"pending",
	"in_progress",
	"resolved",
]);

export const HandoffSchema = z.object({
	id: UuidSchema,
	status: HandoffStatusSchema,
	resolution: z.string().nullable(),
	resolvedAt: DateTimeSchema.nullable(),
	createdAt: DateTimeSchema,
	updatedAt: DateTimeSchema,
	/** A pergunta e o que o assistente respondeu, para quem vai atender. */
	interaction: InteractionSchema,
});

export const UpdateHandoffBodySchema = z
	.object({
		status: HandoffStatusSchema,
		resolution: z.string().trim().min(1).max(5000).optional(),
	})
	.refine((b) => b.status !== "resolved" || b.resolution, {
		message: "Para resolver, informe a resposta dada (resolution).",
		path: ["resolution"],
	});

export const HandoffParamsSchema = z.object({ id: UuidSchema });

export const ListHandoffsQuerySchema = PaginationQuerySchema.extend({
	/** Busca por texto, sem acento nem maiúscula (cada palavra em algum campo). */
	q: SearchQuerySchema,
	status: HandoffStatusSchema.optional(),
	...DateRangeShape,
}).superRefine(checkDateRange);

export const PaginatedHandoffsSchema = PaginatedResponse(HandoffSchema);

export type HandoffStatus = z.infer<typeof HandoffStatusSchema>;
export type UpdateHandoffBody = z.infer<typeof UpdateHandoffBodySchema>;
export type HandoffParams = z.infer<typeof HandoffParamsSchema>;
export type ListHandoffsQuery = z.infer<typeof ListHandoffsQuerySchema>;
