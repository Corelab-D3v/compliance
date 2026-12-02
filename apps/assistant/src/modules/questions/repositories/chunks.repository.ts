import type { QdrantClient } from "@qdrant/js-client-rest";
import type { Chunk } from "@/infra/corpus/parse.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";

/** Consultas ao Qdrant. Coleções versionadas: `<base>_<hash do corpus e do modelo>`. */
export class ChunksRepository implements IChunksRepository {
	private qdrant: QdrantClient;
	private base: string;
	private active: string | null = null;

	constructor({
		qdrant,
		collectionBase,
	}: { qdrant: QdrantClient; collectionBase: string }) {
		this.qdrant = qdrant;
		this.base = collectionBase;
	}

	async isReady(collection: string) {
		const { exists } = await this.qdrant.collectionExists(collection);
		if (!exists) return false;
		const { points_count } = await this.qdrant.getCollection(collection);
		return (points_count ?? 0) > 0;
	}

	async create(collection: string, size: number) {
		if ((await this.qdrant.collectionExists(collection)).exists)
			await this.qdrant.deleteCollection(collection);
		await this.qdrant.createCollection(collection, {
			vectors: { size, distance: "Cosine" },
		});
	}

	async upsert(collection: string, chunks: Chunk[], vectors: number[][]) {
		await this.qdrant.upsert(collection, {
			wait: true,
			points: chunks.map((chunk, i) => ({
				id: chunk.id,
				vector: vectors[i],
				payload: chunk,
			})),
		});
	}

	use(collection: string) {
		this.active = collection;
	}

	async prune(keep: string) {
		const { collections } = await this.qdrant.getCollections();
		for (const c of collections)
			if (c.name.startsWith(`${this.base}_`) && c.name !== keep)
				await this.qdrant.deleteCollection(c.name);
	}

	async search(
		vector: number[],
		referenceDate: number,
		k: number,
		ids?: string[],
	): Promise<Hit[]> {
		if (!this.active) return [];
		const { points } = await this.qdrant.query(this.active, {
			query: vector,
			limit: k,
			with_payload: true,
			filter: {
				must: [
					{ key: "validFrom", range: { lte: referenceDate } },
					{ key: "validTo", range: { gte: referenceDate } },
					...(ids ? [{ has_id: ids }] : []),
				],
			},
		});
		return points.map((p) => ({
			chunk: p.payload as unknown as Chunk,
			score: p.score,
		}));
	}

	async all() {
		const collection = this.active;
		if (!collection) return [];
		const points: { chunk: Chunk; vector: number[] }[] = [];
		// scroll pagina: segue o next_page_offset até o fim
		let offset: string | number | undefined;
		do {
			const page = await this.qdrant.scroll(collection, {
				limit: 256,
				with_payload: true,
				with_vector: true,
				...(offset !== undefined && { offset }),
			});
			for (const p of page.points)
				points.push({
					chunk: p.payload as unknown as Chunk,
					vector: p.vector as number[],
				});
			offset = (page.next_page_offset ?? undefined) as
				| string
				| number
				| undefined;
		} while (offset !== undefined);
		return points.toSorted((a, b) => a.chunk.id.localeCompare(b.chunk.id));
	}

	async ping() {
		try {
			await this.qdrant.getCollections();
			return true;
		} catch {
			return false;
		}
	}
}
