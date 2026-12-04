import type {
	MemoryItem,
	RecalledMemory,
} from "@/modules/memory/schemas/index.js";

/**
 * Fatos da pessoa logada, numa coleção do Qdrant separada da do corpus. O uid é o primeiro
 * argumento de tudo e vira filtro no próprio Qdrant: nunca se lê ou apaga sem ele.
 */
export interface IMemoryRepository {
	/** Upsert pelo id: o mesmo id (uid + chave) substitui o fato anterior. */
	add(uid: string, memory: MemoryItem, vector: number[]): Promise<void>;
	/** Os `k` fatos desse uid mais parecidos com o vetor. */
	search(uid: string, vector: number[], k: number): Promise<RecalledMemory[]>;
	/** Mais recentes primeiro. */
	list(uid: string): Promise<MemoryItem[]>;
	deleteAll(uid: string): Promise<number>;
	/** 0 se o id não for desse uid. */
	deleteOne(uid: string, id: string): Promise<number>;
}
