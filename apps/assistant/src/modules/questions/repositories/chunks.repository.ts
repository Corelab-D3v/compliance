import type { QdrantClient } from "@qdrant/js-client-rest";
import type { Chunk } from "@/infra/corpus/parse.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";

/** Consultas ao Qdrant. A coleção é versionada (base + hash do corpus e do modelo). */
export class ChunksRepository implements IChunksRepository {
	private qdrant: QdrantClient;
	private collection: string;
	private base: string;
	constructor({
		qdrant,
		collection,
		collectionBase,
	}: {
		qdrant: QdrantClient;
		collection: string;
		collectionBase: string;
	}) {
		this.qdrant = qdrant;
		this.collection = collection;
		this.base = collectionBase;
	}

	async isReady() {
		const { exists } = await this.qdrant.collectionExists(this.collection);
		if (!exists) return false;
		const { points_count } = await this.qdrant.getCollection(this.collection);
		return (points_count ?? 0) > 0;
	}

	async create(size: number) {
		if ((await this.qdrant.collectionExists(this.collection)).exists)
			await this.qdrant.deleteCollection(this.collection);
		await this.qdrant.createCollection(this.collection, {
			vectors: { size, distance: "Cosine" },
		});
		// Remove versões antigas do mesmo corpus
		const { collections } = await this.qdrant.getCollections();
		for (const c of collections) {
			if (c.name.startsWith(`${this.base}_`) && c.name !== this.collection)
				await this.qdrant.deleteCollection(c.name);
		}
	}

	async upsert(chunks: Chunk[], vectors: number[][]) {
		await this.qdrant.upsert(this.collection, {
			wait: true,
			points: chunks.map((chunk, i) => ({
				id: chunk.id,
				vector: vectors[i],
				payload: chunk,
			})),
		});
	}

	async search(
		vector: number[],
		referenceDate: number,
		k: number,
	): Promise<Hit[]> {
		const { points } = await this.qdrant.query(this.collection, {
			query: vector,
			limit: k,
			with_payload: true,
			filter: {
				must: [
					{ key: "validFrom", range: { lte: referenceDate } },
					{ key: "validTo", range: { gte: referenceDate } },
				],
			},
		});
		return points.map((p) => ({
			chunk: p.payload as unknown as Chunk,
			score: p.score,
		}));
	}

	async ping() {
		try {
			await this.qdrant.collectionExists(this.collection);
			return true;
		} catch {
			return false;
		}
	}
}
