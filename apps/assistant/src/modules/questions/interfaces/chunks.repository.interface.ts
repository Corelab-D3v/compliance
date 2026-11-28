import type { Chunk } from "@/infra/corpus/parse.js";

export type Hit = { chunk: Chunk; score: number };

/** Trechos do corpus no banco vetorial: Qdrant em produção, memória nos testes e na avaliação. */
export interface IChunksRepository {
	/** true se esta versão do corpus (texto + modelo) já está indexada. */
	isReady(): Promise<boolean>;
	/** Cria a coleção desta versão e apaga as versões antigas. */
	create(size: number): Promise<void>;
	upsert(chunks: Chunk[], vectors: number[][]): Promise<void>;
	/** Busca só entre trechos vigentes na data de referência (AAAAMMDD). */
	search(vector: number[], referenceDate: number, k: number): Promise<Hit[]>;
	ping(): Promise<boolean>;
}
