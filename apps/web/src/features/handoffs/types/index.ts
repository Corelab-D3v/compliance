import { z } from "zod";
import { answerActionSchema, sourceSchema } from "@/features/assistant/types";

export const handoffStatusSchema = z.enum([
  "pending",
  "in_progress",
  "resolved",
]);

export const interactionSchema = z.object({
  id: z.uuid(),
  question: z.string(),
  referenceDate: z.string(),
  action: answerActionSchema,
  answer: z.string(),
  sources: z.array(sourceSchema),
  reason: z.string(),
  promptVersion: z.string(),
  model: z.string().nullable(),
  latencyMs: z.number(),
  clientIp: z.string().nullable(),
  conversationId: z.uuid().nullish(),
  rewrittenQuestion: z.string().nullish(),
  createdAt: z.string(),
});

export const handoffSchema = z.object({
  id: z.uuid(),
  status: handoffStatusSchema,
  resolution: z.string().nullable(),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  interaction: interactionSchema,
});

export const handoffListSchema = z.object({
  data: z.array(handoffSchema),
  meta: z.object({ total: z.number() }),
});

export const attachmentListSchema = z.object({
  data: z.array(
    z.object({
      id: z.uuid(),
      conversationId: z.uuid().nullish(),
      filename: z.string(),
      mime: z.string(),
      sizeBytes: z.number(),
      createdAt: z.string(),
    }),
  ),
});

export const statsSchema = z.object({
  total: z.number(),
  byAction: z.object({
    responder: z.number(),
    abster_e_encaminhar: z.number(),
    manter_fontes: z.number(),
  }),
  abstentionRate: z.number().nullable(),
  handoffs: z.object({
    pending: z.number(),
    in_progress: z.number(),
    resolved: z.number(),
  }),
});

export type HandoffStatus = z.infer<typeof handoffStatusSchema>;
export type Handoff = z.infer<typeof handoffSchema>;
export type Attachment = z.infer<typeof attachmentListSchema>["data"][number];
export type Stats = z.infer<typeof statsSchema>;

/** Por que a Lina não respondeu, em português de gente. */
export const REASON_LABEL: Record<string, string> = {
  model_abstained: "Nenhum documento trata do assunto",
  no_retrieval: "Nenhum trecho vigente encontrado",
  unknown_citation: "Citou um trecho que não recebeu",
  answer_without_citation: "Tentou responder sem fonte",
  invalid_model_reply: "Resposta fora do formato",
  ai_error: "Falha no modelo de IA",
  ai_disabled: "IA desligada no ambiente",
  ensemble_disagreement: "Os modelos não concordaram; encaminhado à equipe",
};
