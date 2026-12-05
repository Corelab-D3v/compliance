import { z } from "zod";
import {
	HandoffKindSchema,
	InteractionSchema,
} from "@/modules/interactions/schemas/index.js";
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

export { HandoffKindSchema };

/** Decisão de cadastro da equipe ao resolver (opcional; faz sentido em dossie_completo, divergencia e depende_documento). */
export const HandoffDecisionSchema = z.enum([
	"aprovado",
	"complementacao",
	"recusado",
]);

export const HandoffSchema = z.object({
	id: UuidSchema,
	status: HandoffStatusSchema,
	/** Por que a Lina encaminhou. */
	kind: HandoffKindSchema,
	resolution: z.string().nullable(),
	/** Só em resolved: a decisão registrada (autor = quem resolveu, nunca devolvido). */
	decision: HandoffDecisionSchema.nullable(),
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
		/** Só junto com status resolved. Reabrir limpa a decisão. */
		decision: HandoffDecisionSchema.optional(),
	})
	.refine((b) => b.status !== "resolved" || b.resolution, {
		message: "Para resolver, informe a resposta dada (resolution).",
		path: ["resolution"],
	})
	.refine((b) => !b.decision || b.status === "resolved", {
		message: "A decisão só vale ao resolver (status resolved).",
		path: ["decision"],
	});

export const HandoffParamsSchema = z.object({ id: UuidSchema });

export const ListHandoffsQuerySchema = PaginationQuerySchema.extend({
	/** Busca por texto, sem acento nem maiúscula (cada palavra em algum campo). */
	q: SearchQuerySchema,
	status: HandoffStatusSchema.optional(),
	kind: HandoffKindSchema.optional(),
	...DateRangeShape,
}).superRefine(checkDateRange);

const n = z.number().int();
export const PaginatedHandoffsSchema = PaginatedResponse(HandoffSchema).extend({
	/** Contagem por motivo com os mesmos filtros (status, data, busca), sem o filtro de kind. */
	byKind: z.object({
		dossie_completo: n,
		divergencia: n,
		alerta_arquivo: n,
		depende_documento: n,
		sem_regra: n,
	}),
});

export type HandoffStatus = z.infer<typeof HandoffStatusSchema>;
export type HandoffKind = z.infer<typeof HandoffKindSchema>;
export type HandoffDecision = z.infer<typeof HandoffDecisionSchema>;
export type HandoffKindCounts = z.infer<
	typeof PaginatedHandoffsSchema
>["byKind"];
export type UpdateHandoffBody = z.infer<typeof UpdateHandoffBodySchema>;
export type HandoffParams = z.infer<typeof HandoffParamsSchema>;
export type ListHandoffsQuery = z.infer<typeof ListHandoffsQuerySchema>;
