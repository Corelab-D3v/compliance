import type { FastifyBaseLogger } from "fastify";
import type { AnswerAction } from "@/modules/questions/schemas/index.js";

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
};

/** Grava a resposta na API (POST /interaction). Nunca lança: o registro não pode derrubar a resposta. */
export interface IInteractionsRecorder {
	record(data: InteractionRecord): Promise<void>;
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
		async record(data) {
			try {
				const res = await (o.fetchImpl ?? fetch)(`${o.apiUrl}/interaction`, {
					method: "POST",
					headers: {
						"content-type": "application/json",
						"x-internal-key": o.internalKey,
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
