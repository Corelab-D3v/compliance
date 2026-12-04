import type {
	MemoryItem,
	RecalledMemory,
} from "@/modules/memory/schemas/index.js";

/**
 * Memórias da pessoa logada, numa coleção do Qdrant separada da do corpus. O uid é o primeiro
 * argumento de tudo e vira filtro no próprio Qdrant: nunca se lê ou apaga sem ele.
 */
export interface IMemoryRepository {
	add(uid: string, memory: MemoryItem, vector: number[]): Promise<void>;
	/** As `k` memórias mais parecidas desse uid, fora da conversa `exceptConversationId` (o limiar fica no service, para logar a nota real). */
	search(
		uid: string,
		vector: number[],
		o: { k: number; exceptConversationId?: string },
	): Promise<RecalledMemory[]>;
	/** Mais recentes primeiro. */
	list(uid: string): Promise<MemoryItem[]>;
	deleteAll(uid: string): Promise<number>;
	/** 0 se o id não for desse uid. */
	deleteOne(uid: string, id: string): Promise<number>;
}
