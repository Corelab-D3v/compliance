import { z } from "zod";
import { sourceSchema } from "@/features/assistant/types";

const ratio = z.object({ ok: z.number(), total: z.number() });

export const evaluationSchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  promptVersion: z.string(),
  chatModel: z.string(),
  embedModel: z.string(),
  topK: z.number(),
  corpusHash: z.string(),
  summary: z.object({
    sets: z.array(
      z.object({
        name: z.string(),
        retrieval: ratio,
        action: ratio,
        citation: ratio,
        pass: ratio,
      }),
    ),
    categories: z.array(z.object({ name: z.string(), pass: ratio })),
    failures: z.array(z.string()).default([]),
    latency: z
      .object({ medianMs: z.number(), p90Ms: z.number(), meanMs: z.number() })
      .nullish(),
  }),
});

export const evaluationListSchema = z.object({
  data: z.array(evaluationSchema),
});

// Só os campos que a página mostra: o zod descarta o resto (trechos citados, motivo), que não vai ao navegador
export const reportSchema = z.object({
  rows: z.array(
    z.object({
      id: z.string(),
      question: z.string(),
      referenceDate: z.string(),
      category: z.string(),
      holdout: z.boolean(),
      expected: z.array(z.string()),
      action: z.string(),
      answer: z.string(),
      sources: z.array(
        sourceSchema.pick({ document: true, version: true, item: true }),
      ),
      retrieval: z.boolean().nullable().optional(),
      actionOk: z.boolean(),
      citationOk: z.boolean(),
      pass: z.boolean(),
    }),
  ),
});

const timing = z.object({ medianMs: z.number(), p90Ms: z.number() });

/** GET /evaluation/compare: rodadas na ordem dos ids e o resultado de cada pergunta em cada uma. */
export const comparisonSchema = z.object({
  runs: z.array(
    z.object({
      id: z.uuid(),
      createdAt: z.string(),
      name: z.string(),
      chatModel: z.string(),
      retrievalMode: z.string().nullable(),
      ensembleMembers: z.array(z.string()).nullable(),
      fusion: z
        .object({
          rrfK: z.number(),
          vectorWeight: z.number(),
          graphWeight: z.number(),
          hubDamping: z.number(),
          maxInserts: z.number().nullish(),
        })
        .nullable(),
      graphCalibration: z
        .enum(["sem grafo", "antes da calibração", "calibrado"])
        .nullable(),
      totals: z.object({
        pass: ratio,
        action: ratio,
        citation: ratio,
        retrieval: ratio,
      }),
      latency: z.object({
        total: timing.nullable(),
        generation: timing.nullable(),
      }),
      categories: z
        .array(z.object({ name: z.string(), pass: ratio }))
        .default([]),
      questionCount: z.number().nullish(),
      questionSet: z.string().nullish(),
      reportAvailable: z.boolean(),
    }),
  ),
  sameQuestionSet: z.boolean().default(true),
  questions: z.array(
    z.object({
      id: z.string(),
      question: z.string().nullable(),
      category: z.string().nullable(),
      results: z.array(
        z
          .object({
            pass: z.boolean(),
            action: z.string().nullable(),
            failure: z
              .object({
                reason: z.string().nullable(),
                checks: z.array(z.string()),
              })
              .nullable(),
          })
          .nullable(),
      ),
      differs: z.boolean(),
    }),
  ),
});

/** GET /evaluation/compare/options: a última rodada de cada modelo e modo, a prova maior primeiro. */
export const compareOptionsSchema = z.array(
  z.object({
    id: z.uuid(),
    createdAt: z.string(),
    label: z.string(),
    model: z.string(),
    promptVersion: z.string().nullish(),
    retrievalMode: z.string().nullish(),
    graphCalibration: z
      .enum(["sem grafo", "antes da calibração", "calibrado"])
      .nullish(),
    pass: ratio,
    questionCount: z.number().nullish(),
  }),
);

export type Ratio = z.infer<typeof ratio>;
export type CompareOption = z.infer<typeof compareOptionsSchema>[number];
export type Comparison = z.infer<typeof comparisonSchema>;
export type ComparedRun = Comparison["runs"][number];
export type ComparedQuestion = Comparison["questions"][number];
export type Evaluation = z.infer<typeof evaluationSchema>;
export type ReportRow = z.infer<typeof reportSchema>["rows"][number];
