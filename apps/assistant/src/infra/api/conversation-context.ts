import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import {
	type ClientFile,
	ClientFileSchema,
} from "@/modules/extractions/schemas/index.js";
import { type Turn, TurnSchema } from "@/modules/questions/schemas/index.js";

const ContextSchema = z.object({
	turns: z.array(TurnSchema),
	quoted: TurnSchema.optional(),
	// API antiga não manda: sem arquivos
	files: z.array(ClientFileSchema).default([]),
});

export type ConversationContext = {
	turns: Turn[];
	quoted?: Turn;
	/** Arquivos que esta pessoa (mesmo IP) enviou na conversa, com o que foi lido deles. */
	files?: ClientFile[];
};
const EMPTY: ConversationContext = { turns: [], files: [] };

/**
 * Últimas trocas da conversa feitas pelo mesmo IP de quem pergunta agora, lidas na API
 * (GET /conversation/:id/context?clientIp=&replyTo=). `quoted`: a troca citada, só se a API
 * confirmar que é desta conversa e do mesmo IP. Sem IP → vazio. Nunca lança: sem contexto a
 * pergunta é tratada sozinha.
 */
export interface IConversationContext {
	recent(
		conversationId: string,
		clientIp: string | undefined,
		replyTo?: string,
	): Promise<ConversationContext>;
}

export const noopConversationContext: IConversationContext = {
	async recent() {
		return EMPTY;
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
		async recent(conversationId, clientIp, replyTo) {
			if (!clientIp) return EMPTY;
			try {
				const res = await (o.fetchImpl ?? fetch)(
					`${o.apiUrl}/conversation/${encodeURIComponent(conversationId)}/context?${new URLSearchParams({ clientIp, ...(replyTo && { replyTo }) })}`,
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
					return EMPTY;
				}
				const parsed = ContextSchema.safeParse(await res.json());
				if (parsed.success) return parsed.data;
				o.logger.warn("contexto da conversa fora do formato");
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao ler o contexto da conversa",
				);
			}
			return EMPTY;
		},
	};
}
