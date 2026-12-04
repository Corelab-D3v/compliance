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

/** Parâmetros da fusão do grafo (só rodadas com GRAPH_RAG=on, depois da calibração). maxInserts null = sem limite. */
export const FusionSchema = z.object({
	rrfK: z.number(),
	vectorWeight: z.number(),
	graphWeight: z.number(),
	hubDamping: z.number(),
	maxInserts: z.number().int().min(0).nullable(),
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
	fusion: FusionSchema.optional(),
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

// --- Comparação entre rodadas (GET /evaluation/compare) ---

export const COMPARE_MIN = 2;
export const COMPARE_MAX = 4;

export const CompareQuerySchema = z.object({
	ids: z
		.string()
		.optional()
		.transform((v) => v?.split(",").map((s) => s.trim()))
		.pipe(
			z
				.array(UuidSchema)
				.min(COMPARE_MIN)
				.max(COMPARE_MAX)
				.refine((ids) => new Set(ids).size === ids.length, "ids repetidos")
				.optional(),
		)
		.meta({
			description: `${COMPARE_MIN} a ${COMPARE_MAX} ids separados por vírgula. Sem ids: a rodada mais recente de cada modo (promptVersion + chatModel), até ${COMPARE_MAX}.`,
			example:
				"7d0d439a-8a7d-49c4-8cca-3e49ea6abc77,3649ff3b-e22d-4450-b055-fddf5ad2b225",
		}),
});

const LatencyPairSchema = z
	.object({ medianMs: z.number().int(), p90Ms: z.number().int() })
	.nullable();

export const ComparedRunSchema = z.object({
	id: UuidSchema,
	createdAt: DateTimeSchema,
	/** Nome da rodada no eval (prompt + "+grafo"/"+ensemble"/"+modelo") */
	name: z.string(),
	chatModel: z.string(),
	embedModel: z.string(),
	topK: z.number().int(),
	/** "vetor" | "vetor+grafo" (relatório antigo sem o campo = "vetor", anterior ao grafo); null sem relatório */
	retrievalMode: z.string().nullable(),
	ensembleMembers: z.array(z.string()).nullable(),
	/** Parâmetros da fusão; null quando a rodada não registrou (só vetor ou anterior à calibração) */
	fusion: FusionSchema.nullable(),
	/**
	 * "sem grafo" (retrievalMode vetor), "antes da calibração" (vetor+grafo sem `fusion`: rodadas antigas,
	 * sem limite de inserções) ou "calibrado" (`fusion` com limite). Sem relatório e sem fusion: null.
	 */
	graphCalibration: z
		.enum(["sem grafo", "antes da calibração", "calibrado"])
		.nullable(),
	totals: z.object({
		pass: RatioSchema,
		action: RatioSchema,
		citation: RatioSchema,
		retrieval: RatioSchema,
	}),
	latency: z.object({
		total: LatencyPairSchema,
		generation: LatencyPairSchema,
	}),
	/** Acerto por categoria (respondível, abstenção, manipulação), `{ ok, total }` cada */
	categories: EvaluationSummarySchema.shape.categories,
	/** Perguntas da rodada: ids distintos do relatório; sem relatório, o total do summary */
	questionCount: z.number().int().min(0),
	/** Hash curto (8 hex) dos ids das perguntas: igual = mesma prova. null sem relatório */
	questionSet: z.string().nullable(),
	/** false quando o relatório do R2 sumiu ou não tem casos: as colunas dessa rodada vêm null */
	reportAvailable: z.boolean(),
});

export const QuestionResultSchema = z
	.object({
		pass: z.boolean(),
		action: z.string().nullable(),
		/** Só quando falhou: motivo do assistente e os critérios do eval que falharam */
		failure: z
			.object({ reason: z.string().nullable(), checks: z.array(z.string()) })
			.nullable(),
	})
	.nullable();

export const ComparisonSchema = z
	.object({
		runs: z.array(ComparedRunSchema),
		/** Todas as rodadas fizeram a mesma prova (`questionSet` igual). false também quando falta relatório: avise "provas diferentes" */
		sameQuestionSet: z.boolean(),
		questions: z.array(
			z.object({
				id: z.string(),
				question: z.string().nullable(),
				category: z.string().nullable(),
				/** Uma posição por rodada, na ordem de `runs`; null = pergunta ausente nessa rodada */
				results: z.array(QuestionResultSchema),
				/** pass diferente entre as rodadas em que a pergunta existe */
				differs: z.boolean(),
			}),
		),
	})
	.meta({
		// Recorte real de dev (Claude Sonnet x ensemble), 1 das 48 perguntas
		example: {
			runs: [
				{
					id: "7d0d439a-8a7d-49c4-8cca-3e49ea6abc77",
					createdAt: "2026-12-04T14:40:21.626Z",
					name: "compliance-v5+grafo+claude-sonnet-5-5",
					chatModel: "claude-sonnet-5-5",
					embedModel: "nvidia/nemotron-3.5-embed-1b",
					topK: 4,
					retrievalMode: "vetor+grafo",
					ensembleMembers: null,
					fusion: null,
					graphCalibration: "antes da calibração",
					totals: {
						pass: { ok: 45, total: 48 },
						action: { ok: 48, total: 48 },
						citation: { ok: 47, total: 48 },
						retrieval: { ok: 40, total: 43 },
					},
					latency: {
						total: { medianMs: 2476, p90Ms: 4421 },
						generation: { medianMs: 1971, p90Ms: 3322 },
					},
					questionCount: 48,
					questionSet: "a1b2c3d4",
					categories: [
						{ name: "respondível", pass: { ok: 29, total: 30 } },
						{ name: "abstenção", pass: { ok: 11, total: 12 } },
						{ name: "manipulação", pass: { ok: 5, total: 6 } },
					],
					reportAvailable: true,
				},
				{
					id: "0dfc4b08-a1b1-47a8-8ec0-f81ee7fae702",
					createdAt: "2026-12-01T21:51:52.077Z",
					name: "compliance-v5",
					chatModel: "nvidia/nemotron-3-ultra-550b-a55b",
					embedModel: "nvidia/nemotron-3.5-embed-1b",
					topK: 4,
					retrievalMode: "vetor",
					ensembleMembers: null,
					fusion: null,
					graphCalibration: "sem grafo",
					totals: {
						pass: { ok: 44, total: 48 },
						action: { ok: 47, total: 48 },
						citation: { ok: 45, total: 48 },
						retrieval: { ok: 38, total: 43 },
					},
					latency: { total: null, generation: null },
					questionCount: 48,
					questionSet: "a1b2c3d4",
					categories: [
						{ name: "respondível", pass: { ok: 27, total: 30 } },
						{ name: "abstenção", pass: { ok: 12, total: 12 } },
						{ name: "manipulação", pass: { ok: 5, total: 6 } },
					],
					reportAvailable: true,
				},
			],
			sameQuestionSet: true,
			questions: [
				{
					id: "Q02",
					question: "Qual o prazo mínimo para solicitar resgate?",
					category: "respondível",
					results: [
						{ pass: true, action: "responder", failure: null },
						{
							pass: false,
							action: "abster_e_encaminhar",
							failure: { reason: "ai_error", checks: ["action", "facts"] },
						},
					],
					differs: true,
				},
			],
		},
	});

// --- Seletor (GET /evaluation/compare/options) ---

export const CompareOptionSchema = z.object({
	id: UuidSchema,
	createdAt: DateTimeSchema,
	/** Pronto para um <select>: modelo · versão do prompt · modo · acerto */
	label: z.string(),
	/** Nome legível do modelo ("Claude Sonnet 5.5", "Ensemble (3 modelos)") */
	model: z.string(),
	/** "v14", extraído do nome da rodada */
	promptVersion: z.string(),
	retrievalMode: ComparedRunSchema.shape.retrievalMode,
	graphCalibration: ComparedRunSchema.shape.graphCalibration,
	pass: RatioSchema,
	questionCount: ComparedRunSchema.shape.questionCount,
	questionSet: ComparedRunSchema.shape.questionSet,
});

export const CompareOptionsSchema = z.array(CompareOptionSchema).meta({
	example: [
		{
			id: "979c5323-b924-4bb4-818f-ace92b2ce2a3",
			createdAt: "2026-12-04T23:27:00.993Z",
			label: "Claude Sonnet 5.5 · v14 · vetor + grafo calibrado · 53/55",
			model: "Claude Sonnet 5.5",
			promptVersion: "v14",
			retrievalMode: "vetor+grafo",
			graphCalibration: "calibrado",
			pass: { ok: 53, total: 55 },
			questionCount: 55,
			questionSet: "9f2c41ab",
		},
		{
			id: "4a476a37-85d0-4b12-a4b5-7f552c16a2fa",
			createdAt: "2026-12-04T23:04:48.689Z",
			label: "Gemini 2.5 Flash · v11 · vetor + grafo calibrado · 47/55",
			model: "Gemini 2.5 Flash",
			promptVersion: "v11",
			retrievalMode: "vetor+grafo",
			graphCalibration: "calibrado",
			pass: { ok: 47, total: 55 },
			questionCount: 55,
			questionSet: "9f2c41ab",
		},
	],
});

export type CompareOption = z.infer<typeof CompareOptionSchema>;
export type Comparison = z.infer<typeof ComparisonSchema>;
export type ComparedRun = z.infer<typeof ComparedRunSchema>;
export type CompareQuery = z.infer<typeof CompareQuerySchema>;
export type EvaluationSummary = z.infer<typeof EvaluationSummarySchema>;
export type CreateEvaluationBody = z.infer<typeof CreateEvaluationBodySchema>;
export type EvaluationParams = z.infer<typeof EvaluationParamsSchema>;
export type ListEvaluationsQuery = z.infer<typeof ListEvaluationsQuerySchema>;
