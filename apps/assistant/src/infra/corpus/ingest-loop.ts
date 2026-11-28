import type { FastifyBaseLogger } from "fastify";
import type { CorpusSnapshot } from "./source.js";

/**
 * Indexa o corpus e, se falhar, tenta de novo com backoff (até 60 s). Se subiu com o corpus do
 * repositório porque a API estava fora, continua tentando até indexar o da API.
 * Timers injetáveis nos testes.
 */
export function ingestLoop(o: {
	ingest: () => Promise<{ origin: CorpusSnapshot["origin"] }>;
	apiUrl?: string;
	logger: Pick<FastifyBaseLogger, "info" | "warn" | "error">;
	schedule?: (fn: () => void, ms: number) => unknown;
}) {
	const schedule = o.schedule ?? setTimeout;
	const run = async (attempt = 1): Promise<void> => {
		const retry = () =>
			schedule(() => run(attempt + 1), Math.min(60_000, 5_000 * attempt));
		try {
			const result = await o.ingest();
			o.logger.info(result, "corpus indexado");
			if (result.origin === "repo" && o.apiUrl) {
				o.logger.warn(
					{ attempt },
					"corpus do repositório: tentando a API de novo",
				);
				retry();
			}
		} catch (error) {
			o.logger.error({ err: error, attempt }, "falha ao indexar o corpus");
			retry();
		}
	};
	return run();
}
