import { createHash } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import {
	type Chunk,
	isoToInt,
	loadCorpus,
	OPEN_ENDED,
	parseDocument,
} from "./parse.js";

type ApiDocument = {
	filename: string;
	title: string;
	version: string;
	validFrom: string;
	validTo: string | null;
	text: string;
};

export type CorpusSnapshot = {
	chunks: Chunk[];
	hash: string;
	origin: "api" | "repo";
};

/**
 * Corpus oficial: vem da API (GET /documents/corpus), com a vigência gravada no banco (a versão
 * nova encerra a anterior lá, não no texto). Sem a API, usa os arquivos do repositório.
 */
export async function loadCorpusSource(o: {
	apiUrl?: string;
	fallbackDir: string;
	fetchImpl?: typeof fetch;
	logger: Pick<FastifyBaseLogger, "warn">;
}): Promise<CorpusSnapshot> {
	if (o.apiUrl) {
		try {
			const res = await (o.fetchImpl ?? fetch)(
				new URL("/documents/corpus", o.apiUrl),
				{
					signal: AbortSignal.timeout(10_000),
				},
			);
			if (!res.ok) throw new Error(`API answered ${res.status}`);
			const body = (await res.json()) as { data: ApiDocument[] };
			if (body.data.length > 0) {
				const chunks = body.data.flatMap((d) =>
					parseDocument(d.filename, d.text).map((c) => ({
						...c,
						validFrom: isoToInt(d.validFrom),
						validTo: d.validTo ? isoToInt(d.validTo) : OPEN_ENDED,
					})),
				);
				const hash = createHash("sha256")
					.update(JSON.stringify(body.data))
					.digest("hex");
				return { chunks, hash, origin: "api" };
			}
			o.logger.warn("API sem documentos: usando o corpus do repositório");
		} catch (error) {
			o.logger.warn(
				{ err: (error as Error).message },
				"corpus da API indisponível: usando o do repositório",
			);
		}
	}
	const { chunks, hash } = await loadCorpus(o.fallbackDir);
	return { chunks, hash, origin: "repo" };
}
