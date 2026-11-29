import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import { type Turn, TurnSchema } from "@/modules/questions/schemas/index.js";

const ContextSchema = z.object({ turns: z.array(TurnSchema) });

/**
 * Últimas trocas da conversa feitas pelo mesmo IP de quem pergunta agora, lidas na API
 * (GET /conversations/:id/context?clientIp=). Sem IP → []. Nunca lança: sem contexto a
 * pergunta é tratada sozinha.
 */
export interface IConversationContext {
	recent(conversationId: string, clientIp: string | undefined): Promise<Turn[]>;
}

export const noopConversationContext: IConversationContext = {
	async recent() {
		return [];
	},
};

export function apiConversationContext(o: {
	apiUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IConversationContext {
	return {
		async recent(conversationId, clientIp) {
			if (!clientIp) return [];
			try {
				const res = await (o.fetchImpl ?? fetch)(
					`${o.apiUrl}/conversations/${encodeURIComponent(conversationId)}/context?${new URLSearchParams({ clientIp })}`,
					{
						headers: { "x-internal-key": o.internalKey },
						signal: AbortSignal.timeout(o.timeoutMs ?? 2000),
					},
				);
				if (!res.ok) {
					o.logger.warn(
						{ status: res.status },
						"falha ao ler o contexto da conversa",
					);
					return [];
				}
				const parsed = ContextSchema.safeParse(await res.json());
				if (parsed.success) return parsed.data.turns;
				o.logger.warn("contexto da conversa fora do formato");
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao ler o contexto da conversa",
				);
			}
			return [];
		},
	};
}
