import type { Chunk } from "@/infra/corpus/parse.js";

export type Hit = { chunk: Chunk; score: number };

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
	/** Busca só entre trechos vigentes na data de referência (AAAAMMDD). */
	search(vector: number[], referenceDate: number, k: number): Promise<Hit[]>;
	ping(): Promise<boolean>;
}
