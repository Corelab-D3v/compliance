import type { Embedder } from "@/ai/nvidia.js";
import type { Chunk } from "@/corpus/parse.js";
import type { VectorStore } from "@/store/vector-store.js";

/** Indexa o corpus se esta versão (texto + modelo) ainda não estiver no banco vetorial. */
export async function ingest(
	embedder: Embedder,
	store: VectorStore,
	chunks: Chunk[],
) {
	if (await store.isReady()) return { created: false, chunks: chunks.length };
	const vectors = await embedder.embed(
		chunks.map((c) => c.text),
		"passage",
	);
	await store.create(vectors[0].length);
	await store.upsert(chunks, vectors);
	return { created: true, chunks: chunks.length };
}
