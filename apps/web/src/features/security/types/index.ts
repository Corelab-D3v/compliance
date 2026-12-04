import { z } from "zod";

export const incidentStatusSchema = z.enum([
  "open",
  "acknowledged",
  "resolved",
]);
export const incidentRuleSchema = z.enum([
  "varredura",
  "forca_bruta",
  "abuso",
  "ataque_assistente",
  "upload_suspeito",
]);

export const incidentSchema = z.object({
  id: z.uuid(),
  createdAt: z.string(),
  rule: incidentRuleSchema,
  ip: z.string(),
  eventCount: z.number(),
  windowStart: z.string(),
  windowEnd: z.string(),
  // Amostra vinda de quem atacou: path é texto livre, só exibido como texto
  sample: z.array(
    z.object({
      createdAt: z.string(),
      type: z.string(),
      method: z.string().nullable(),
      path: z.string().nullable(),
      status: z.number().nullable(),
    }),
  ),
  summary: z.string(),
  whereToLook: z.string(),
  immediateAction: z.string(),
  aiGenerated: z.boolean(),
  status: incidentStatusSchema,
  emailedAt: z.string().nullable(),
});

export const incidentListSchema = z.object({
  data: z.array(incidentSchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    limit: z.number(),
    totalPages: z.number(),
  }),
});

export type Incident = z.infer<typeof incidentSchema>;
export type IncidentRule = z.infer<typeof incidentRuleSchema>;
export type IncidentStatus = z.infer<typeof incidentStatusSchema>;

/** As regras de detecção da API, por IP e janela de 1 minuto. */
export const RULES: Record<
  IncidentRule,
  { label: string; threshold: string; event: string }
> = {
  varredura: {
    label: "Varredura",
    threshold: "20+ respostas 404 em 1 min",
    event: "not_found",
  },
  forca_bruta: {
    label: "Força bruta",
    threshold: "5+ chaves internas erradas em 1 min",
    event: "bad_key",
  },
  abuso: {
    label: "Abuso de limite",
    threshold: "10+ bloqueios de limite em 1 min",
    event: "rate_limited",
  },
  ataque_assistente: {
    label: "Ataque ao assistente",
    threshold: "3+ tentativas de manipulação em 1 min",
    event: "manipulation",
  },
  upload_suspeito: {
    label: "Upload suspeito",
    threshold: "3+ arquivos recusados em 1 min",
    event: "upload_rejected",
  },
};
