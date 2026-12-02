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

type Point = { chunk: Chunk; vector: number[] };

/**
 * Mesma regra de vigência do Qdrant, em memória: testes e `npm run eval` sem Qdrant.
 * shortcut: busca linear, serve só para corpus pequeno.
 */
export class MemoryChunksRepository implements IChunksRepository {
	private store = new Map<string, Point[]>();
	private active: string | null = null;

	collections() {
		return [...this.store.keys()];
	}

	async isReady(collection: string) {
		return (this.store.get(collection)?.length ?? 0) > 0;
	}

	async create(collection: string) {
		this.store.set(collection, []);
	}

	async upsert(collection: string, chunks: Chunk[], vectors: number[][]) {
		const points = this.store.get(collection) ?? [];
		chunks.forEach((chunk, i) => {
			points.push({ chunk, vector: vectors[i] });
		});
		this.store.set(collection, points);
	}

	use(collection: string) {
		this.active = collection;
	}

	async prune(keep: string) {
		for (const name of this.store.keys())
			if (name !== keep) this.store.delete(name);
	}

	async search(
		vector: number[],
		referenceDate: number,
		k: number,
		ids?: string[],
	): Promise<Hit[]> {
		return (this.store.get(this.active ?? "") ?? [])
			.filter(
				(p) =>
					p.chunk.validFrom <= referenceDate &&
					p.chunk.validTo >= referenceDate &&
					(!ids || ids.includes(p.chunk.id)),
			)
			.map((p) => ({ chunk: p.chunk, score: cosine(vector, p.vector) }))
			.toSorted((a, b) => b.score - a.score)
			.slice(0, k);
	}

	async all() {
		return (this.store.get(this.active ?? "") ?? []).toSorted((a, b) =>
			a.chunk.id.localeCompare(b.chunk.id),
		);
	}

	async ping() {
		return true;
	}
}
