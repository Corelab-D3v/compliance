import type { Chunk } from "@/infra/corpus/parse.js";

/** Remoção de uma fonte: a mesma base sem os documentos listados no caso (`sem_documentos`). */
export const withoutDocuments = <T extends { chunks: Chunk[] }>(
	corpus: T,
	documents: string[] = [],
): T => ({
	...corpus,
	chunks: corpus.chunks.filter((c) => !documents.includes(c.document)),
});
