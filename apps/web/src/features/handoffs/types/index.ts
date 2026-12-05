import { z } from "zod";
import {
  answerActionSchema,
  handoffDecisionSchema,
  sourceSchema,
} from "@/features/assistant/types";

export const handoffStatusSchema = z.enum([
  "pending",
  "in_progress",
  "resolved",
]);

// Por que a Lina encaminhou (decidido no assistente); API antiga ou valor novo = sem_regra
export const handoffKindSchema = z.enum([
  "dossie_completo",
  "divergencia",
  "alerta_arquivo",
  "depende_documento",
  "sem_regra",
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
  kind: handoffKindSchema.catch("sem_regra"),
  resolution: z.string().nullable(),
  decision: handoffDecisionSchema.nullish().catch(null),
  resolvedAt: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  interaction: interactionSchema,
});

const count = z.number().int();
export const handoffListSchema = z.object({
  data: z.array(handoffSchema),
  meta: z.object({ total: z.number() }),
  // Contagem por motivo com os mesmos filtros, sem o de motivo (API antiga não manda)
  byKind: z
    .object({
      dossie_completo: count,
      divergencia: count,
      alerta_arquivo: count,
      depende_documento: count,
      sem_regra: count,
    })
    .optional(),
});

const moneySchema = z.object({
  descricao: z.string(),
  valor: z.number(),
  moeda: z.string(),
});

/** O que a Lina leu de um arquivo do cliente (API `attachments.extraction`). Dado do cliente, não decisão. */
export const extractionSchema = z.object({
  status: z.enum(["pendente", "lido", "ilegivel", "indisponivel"]),
  data: z
    .object({
      tipoDocumento: z.enum([
        "ficha_cadastral",
        "comprovante_endereco",
        "declaracao_origem",
        "comprovante_renda",
        "declaracao_financeira",
        "outro",
      ]),
      campos: z.object({
        nome: z.string().nullish(),
        documentoIdentificador: z.string().nullish(),
        endereco: z.string().nullish(),
        valores: z.array(moneySchema).nullish(),
        parcelasSemEvidencia: z.array(moneySchema).nullish(),
        datas: z
          .array(z.object({ descricao: z.string(), data: z.string() }))
          .nullish(),
        pep: z.boolean().nullish(),
      }),
      legivel: z.boolean(),
      resumo: z.string().nullish(),
      alertas: z.array(
        z.enum([
          "instrucao_suspeita",
          "dados_incompletos",
          "possivel_adulteracao",
          "valores_truncados",
        ]),
      ),
    })
    .nullable(),
});

export const attachmentListSchema = z.object({
  data: z.array(
    z.object({
      id: z.uuid(),
      conversationId: z.uuid().nullish(),
      filename: z.string(),
      mime: z.string(),
      sizeBytes: z.number(),
      // API antiga não manda: sem leitura
      extraction: extractionSchema.nullish(),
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
export type HandoffKind = z.infer<typeof handoffKindSchema>;
export type { HandoffDecision } from "@/features/assistant/types";
export type Handoff = z.infer<typeof handoffSchema>;
export type Attachment = z.infer<typeof attachmentListSchema>["data"][number];
export type Stats = z.infer<typeof statsSchema>;
export type Extraction = z.infer<typeof extractionSchema>;
export type ExtractedData = NonNullable<Extraction["data"]>;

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
  suspicious_file: "Arquivo do cliente com instrução suspeita",
  file_review: "Arquivo do cliente para conferência humana",
  conversa: "Cumprimento ou agradecimento, sem regra",
};
