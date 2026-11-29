import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import type { Incident } from "@/infra/db/schema/index.js";
import { maskIp } from "@/shared/mask-ip.js";

const AiSummarySchema = z.object({
	summary: z.string().min(1),
	whereToLook: z.string().min(1),
	immediateAction: z.string().min(1),
});
export type AiSummary = z.infer<typeof AiSummarySchema>;

/** Pede ao assistente o resumo legível do incidente. Nunca lança: erro, timeout ou 503 → null (fica o texto padrão). */
export interface IIncidentSummarizer {
	summarize(incident: Incident): Promise<AiSummary | null>;
}

export const noopIncidentSummarizer: IIncidentSummarizer = {
	summarize: async () => null,
};

export function assistantIncidentSummarizer(o: {
	assistantUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IIncidentSummarizer {
	return {
		async summarize(incident) {
			try {
				const res = await (o.fetchImpl ?? fetch)(
					new URL("/incident-summaries", o.assistantUrl),
					{
						method: "POST",
						headers: {
							"x-internal-key": o.internalKey,
							"content-type": "application/json",
						},
						body: JSON.stringify({
							rule: incident.rule,
							// O IP completo não sai para terceiros (LGPD); o resumo só precisa da faixa
							ip: maskIp(incident.ip),
							eventCount: incident.eventCount,
							windowStart: incident.windowStart.toISOString(),
							windowEnd: incident.windowEnd.toISOString(),
							sample: incident.sample,
						}),
						signal: AbortSignal.timeout(o.timeoutMs ?? 30_000),
					},
				);
				if (!res.ok) {
					o.logger.warn(
						{ status: res.status },
						"assistente não resumiu o incidente",
					);
					return null;
				}
				const parsed = AiSummarySchema.safeParse(await res.json());
				if (!parsed.success) {
					o.logger.warn("resumo do incidente fora do formato");
					return null;
				}
				return parsed.data;
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao pedir o resumo do incidente",
				);
				return null;
			}
		},
	};
}
