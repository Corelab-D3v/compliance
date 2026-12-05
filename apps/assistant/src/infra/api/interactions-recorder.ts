import type { FastifyBaseLogger } from "fastify";
import type {
	AnswerAction,
	HandoffKind,
} from "@/modules/questions/schemas/index.js";

export type InteractionRecord = {
	/** Gerado pelo assistente, para devolver na resposta sem esperar a API. */
	id: string;
	question: string;
	referenceDate: string;
	action: AnswerAction;
	answer: string;
	sources: {
		document: string;
		version: string;
		item: string;
		excerpt: string;
	}[];
	reason: string;
	promptVersion: string;
	model: string | null;
	latencyMs: number;
	clientIp?: string;
	conversationId?: string;
	/** Só quando a reescrita foi usada (a API não aceita null). */
	rewrittenQuestion?: string;
	/** Só quando a mensagem citada foi conferida (mesma conversa e IP). */
	replyToInteractionId?: string;
	replyToKind?: "lina" | "pergunta" | "equipe";
	/** Só com abster_e_encaminhar: motivo do encaminhamento (a API usa sem_regra sem ele). */
	handoffKind?: HandoffKind;
};

/**
 * Grava a resposta na API (POST /interaction). Nunca lança: o registro não pode derrubar a resposta.
 * `authorization`: o header que o site repassou (ID token de quem perguntou logado); a API valida e
 * liga a interação ao uid. Vai só como header, nunca no corpo.
 */
export interface IInteractionsRecorder {
	record(data: InteractionRecord, authorization?: string): Promise<void>;
}

export const noopInteractionsRecorder: IInteractionsRecorder = {
	async record() {},
};

export function apiInteractionsRecorder(o: {
	apiUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IInteractionsRecorder {
	return {
		async record(data, authorization) {
			try {
				const res = await (o.fetchImpl ?? fetch)(`${o.apiUrl}/interaction`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-internal-key": o.internalKey,
						...(authorization?.startsWith("Bearer ") && { authorization }),
					},
					body: JSON.stringify(data),
					signal: AbortSignal.timeout(o.timeoutMs ?? 3000),
				});
				// Não loga o corpo: pode ecoar a requisição
				if (!res.ok)
					o.logger.warn(
						{ status: res.status },
						"falha ao gravar interação na API",
					);
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao gravar interação na API",
				);
			}
		},
	};
}
