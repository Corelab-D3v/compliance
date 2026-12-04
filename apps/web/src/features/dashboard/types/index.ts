import { z } from "zod";

const ms = z.number().nullable();
const counts = {
  /** Perguntas sobre regra (sem a conversa social). */
  total: z.number(),
  responder: z.number(),
  abster_e_encaminhar: z.number(),
  manter_fontes: z.number(),
  conversar: z.number(),
};

/** GET /interaction/metrics: só agregados (dias em São Paulo). */
export const metricsSchema = z.object({
  from: z.string(),
  to: z.string(),
  bucket: z.enum(["day", "week"]),
  totals: z.object({
    ...counts,
    abstentionRate: z.number().nullable(),
    latency: z.object({ p50: ms, p90: ms }),
  }),
  series: z.array(z.object({ start: z.string(), ...counts })),
  models: z.array(
    z.object({ model: z.string().nullable(), count: z.number() }),
  ),
  topHandoffs: z.array(z.object({ question: z.string(), count: z.number() })),
});

export type Metrics = z.infer<typeof metricsSchema>;
