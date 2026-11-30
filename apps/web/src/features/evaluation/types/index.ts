import { z } from "zod";

// Espelha EvaluationSchema da API (apps/api/src/modules/evaluations/schemas).
export const ratioSchema = z.object({
  ok: z.number().int().min(0),
  total: z.number().int().min(0),
});

export const evaluationSchema = z.object({
  id: z.uuid(),
  createdAt: z.iso.datetime({ offset: true }),
  promptVersion: z.string(),
  chatModel: z.string(),
  embedModel: z.string(),
  topK: z.number().int(),
  corpusHash: z.string(),
  summary: z.object({
    sets: z.array(
      z.object({
        name: z.enum(["desenvolvimento", "holdout", "total"]),
        retrieval: ratioSchema,
        action: ratioSchema,
        citation: ratioSchema,
        pass: ratioSchema,
      }),
    ),
    categories: z.array(
      z.object({
        name: z.enum(["respondível", "abstenção", "manipulação"]),
        pass: ratioSchema,
      }),
    ),
    failures: z.array(z.string()),
  }),
});

export const evaluationListSchema = z.object({
  data: z.array(evaluationSchema),
  meta: z.object({ total: z.number().int() }),
});

export type Ratio = z.infer<typeof ratioSchema>;
export type Evaluation = z.infer<typeof evaluationSchema>;
export type EvaluationList = z.infer<typeof evaluationListSchema>;
