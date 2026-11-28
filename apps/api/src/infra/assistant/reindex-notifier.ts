import type { FastifyBaseLogger } from "fastify";

/** Avisa o assistente que o corpus mudou. Nunca lança: o upload não depende disso. */
export interface IReindexNotifier {
	reindex(): Promise<void>;
}

export const noopReindexNotifier: IReindexNotifier = { async reindex() {} };

export function assistantReindexNotifier(o: {
	assistantUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IReindexNotifier {
	return {
		async reindex() {
			try {
				const res = await (o.fetchImpl ?? fetch)(
					new URL("/reindex", o.assistantUrl),
					{
						method: "POST",
						headers: { "x-internal-key": o.internalKey },
						signal: AbortSignal.timeout(o.timeoutMs ?? 5000),
					},
				);
				if (!res.ok)
					o.logger.warn({ status: res.status }, "assistente recusou o reindex");
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao avisar o assistente",
				);
			}
		},
	};
}
