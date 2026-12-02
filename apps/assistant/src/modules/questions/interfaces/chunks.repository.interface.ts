import type { Chunk } from "@/infra/corpus/parse.js";

export type Hit = {
	chunk: Chunk;
	score: number;
	/** De onde veio, com o grafo ligado: "grafo" quando a busca vetorial sozinha não trouxe. */
	via?: "vetor" | "grafo";
};

/**
 * Trechos do corpus no banco vetorial (Qdrant em produção, memória nos testes e na avaliação).
 * Cada versão do corpus tem sua coleção; as buscas usam a escolhida em `use`.
 */
export interface IChunksRepository {
	/** true se esta coleção já existe com pontos. */
	isReady(collection: string): Promise<boolean>;
	create(collection: string, size: number): Promise<void>;
	upsert(
		collection: string,
		chunks: Chunk[],
		vectors: number[][],
	): Promise<void>;
	/** Passa a buscar nesta coleção. */
	use(collection: string): void;
	/** Apaga as outras coleções do corpus (chamar depois de `use`). */
	prune(keep: string): Promise<void>;
	/** Busca só entre trechos vigentes na data de referência (AAAAMMDD); com `ids`, só entre eles. */
	search(
		vector: number[],
		referenceDate: number,
		k: number,
		ids?: string[],
	): Promise<Hit[]>;
	/** Todos os trechos da coleção em uso, com o vetor, em ordem de id (telas de inspeção). */
	all(): Promise<{ chunk: Chunk; vector: number[] }[]>;
	ping(): Promise<boolean>;
}
