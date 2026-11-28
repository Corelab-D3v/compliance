import type { Chunk } from "@/infra/corpus/parse.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";

const cosine = (a: number[], b: number[]) => {
	let dot = 0;
	let na = 0;
	let nb = 0;
	for (let i = 0; i < a.length; i++) {
		dot += a[i] * b[i];
		na += a[i] * a[i];
		nb += b[i] * b[i];
	}
	return dot / (Math.sqrt(na) * Math.sqrt(nb) || 1);
};

/**
 * Mesma regra de vigência do Qdrant, em memória: testes e `npm run eval` sem Qdrant.
 * shortcut: busca linear, serve só para corpus pequeno.
 */
export class MemoryChunksRepository implements IChunksRepository {
	private points: { chunk: Chunk; vector: number[] }[] = [];

	async isReady() {
		return this.points.length > 0;
	}

	async create() {
		this.points = [];
	}

	async upsert(chunks: Chunk[], vectors: number[][]) {
		chunks.forEach((chunk, i) => {
			this.points.push({ chunk, vector: vectors[i] });
		});
	}

	async search(
		vector: number[],
		referenceDate: number,
		k: number,
	): Promise<Hit[]> {
		return this.points
			.filter(
				(p) =>
					p.chunk.validFrom <= referenceDate &&
					p.chunk.validTo >= referenceDate,
			)
			.map((p) => ({ chunk: p.chunk, score: cosine(vector, p.vector) }))
			.toSorted((a, b) => b.score - a.score)
			.slice(0, k);
	}

	async ping() {
		return true;
	}
}
