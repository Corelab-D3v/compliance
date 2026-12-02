import { z } from "zod";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";

/** Razão sempre com numerador e denominador, nunca só a porcentagem. */
export const RatioSchema = z.object({
	ok: z.number().int().min(0),
	total: z.number().int().min(0),
});

export const EvaluationSummarySchema = z.object({
	sets: z
		.array(
			z.object({
				name: z.enum(["desenvolvimento", "holdout", "total"]),
				retrieval: RatioSchema,
				action: RatioSchema,
				citation: RatioSchema,
				pass: RatioSchema,
			}),
		)
		.length(3),
	categories: z.array(
		z.object({
			name: z.enum(["respondível", "abstenção", "manipulação"]),
			pass: RatioSchema,
		}),
	),
	/** ids das perguntas que falharam */
	failures: z.array(z.string()),
	/** Tempo de resposta por pergunta, sem a pausa do eval. Opcional: rodadas antigas não têm. */
	latency: z
		.object({
			medianMs: z.number().int().min(0),
			p90Ms: z.number().int().min(0),
			meanMs: z.number().int().min(0),
		})
		.optional(),
});

const MetaFields = {
	promptVersion: z.string().min(1).max(50),
	chatModel: z.string().min(1).max(120),
	embedModel: z.string().min(1).max(120),
	topK: z.number().int().min(1),
	corpusHash: z.string().min(1).max(64),
};

export const CreateEvaluationBodySchema = z.object({
	...MetaFields,
	summary: EvaluationSummarySchema,
	// Guardado como veio (versões futuras do script podem mandar campos novos)
	report: z.unknown(),
});

export const EvaluationSchema = z.object({
	id: UuidSchema,
	createdAt: DateTimeSchema,
	...MetaFields,
	summary: EvaluationSummarySchema,
});

export const EvaluationParamsSchema = z.object({ id: UuidSchema });
export const ListEvaluationsQuerySchema = PaginationQuerySchema;
export const PaginatedEvaluationsSchema = PaginatedResponse(EvaluationSchema);

export type EvaluationSummary = z.infer<typeof EvaluationSummarySchema>;
export type CreateEvaluationBody = z.infer<typeof CreateEvaluationBodySchema>;
export type EvaluationParams = z.infer<typeof EvaluationParamsSchema>;
export type ListEvaluationsQuery = z.infer<typeof ListEvaluationsQuerySchema>;
