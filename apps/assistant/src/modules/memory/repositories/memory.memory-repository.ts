import type { IMemoryRepository } from "@/modules/memory/interfaces/memory.repository.interface.js";
import type { MemoryItem } from "@/modules/memory/schemas/index.js";

const cosine = (a: number[], b: number[]) => {
	let dot = 0;
	let na = 0;
	let nb = 0;
	for (let i = 0; i < a.length; i++) {
		dot += a[i] * b[i];
		na += a[i] ** 2;
		nb += b[i] ** 2;
	}
	return dot / (Math.sqrt(na * nb) || 1);
};

/** Em memória, para os testes do fluxo (o filtro no Qdrant é testado em memory.repository.test.ts). */
export class InMemoryMemoryRepository implements IMemoryRepository {
	points: { uid: string; memory: MemoryItem; vector: number[] }[] = [];

	async add(uid: string, memory: MemoryItem, vector: number[]) {
		this.points = this.points.filter((p) => p.memory.id !== memory.id);
		this.points.push({ uid, memory, vector });
	}

	async search(
		uid: string,
		vector: number[],
		o: { k: number; minScore: number; exceptConversationId?: string },
	) {
		return this.points
			.filter(
				(p) =>
					p.uid === uid && p.memory.conversationId !== o.exceptConversationId,
			)
			.map((p) => ({
				text: p.memory.text,
				createdAt: p.memory.createdAt,
				score: cosine(vector, p.vector),
			}))
			.filter((m) => m.score >= o.minScore)
			.toSorted((a, b) => b.score - a.score)
			.slice(0, o.k);
	}

	async list(uid: string) {
		return this.points
			.filter((p) => p.uid === uid)
			.map((p) => p.memory)
			.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	async deleteAll(uid: string) {
		const before = this.points.length;
		this.points = this.points.filter((p) => p.uid !== uid);
		return before - this.points.length;
	}

	async deleteOne(uid: string, id: string) {
		const before = this.points.length;
		this.points = this.points.filter(
			(p) => !(p.uid === uid && p.memory.id === id),
		);
		return before - this.points.length;
	}
}
