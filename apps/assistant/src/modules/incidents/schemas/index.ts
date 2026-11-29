import { z } from "zod";

/** Um evento da amostra, como a API grava (o atacante controla method e path). */
const SampleEventSchema = z.object({
	createdAt: z.string(),
	type: z.string(),
	method: z.string().nullable(),
	path: z.string().nullable(),
	status: z.number().int().nullable(),
});

export const IncidentSummaryBodySchema = z.object({
	rule: z.string().min(1).max(50),
	ip: z.string().min(1).max(45),
	eventCount: z.number().int().nonnegative(),
	windowStart: z.string(),
	windowEnd: z.string(),
	sample: z.array(SampleEventSchema).max(50),
});

/** O que o modelo devolve e o que a rota responde. */
export const IncidentSummarySchema = z.object({
	summary: z.string().trim().min(1).max(600),
	whereToLook: z.string().trim().min(1).max(600),
	immediateAction: z.string().trim().min(1).max(600),
});

export type IncidentSummaryBody = z.infer<typeof IncidentSummaryBodySchema>;
export type IncidentSummary = z.infer<typeof IncidentSummarySchema>;
