import { QdrantClient } from "@qdrant/js-client-rest";
import type { Chunk } from "@/corpus/parse.js";

export type Hit = { chunk: Chunk; score: number };

/** Porta do banco vetorial: Qdrant em produção, memória nos testes e na avaliação local. */
export interface VectorStore {
	/** true se esta versão do corpus já está indexada. */
	isReady(): Promise<boolean>;
	/** Cria a coleção desta versão e apaga as versões antigas. */
	create(size: number): Promise<void>;
	upsert(chunks: Chunk[], vectors: number[][]): Promise<void>;
	/** Busca só entre trechos vigentes na data de referência (AAAAMMDD). */
	search(vector: number[], referenceDate: number, k: number): Promise<Hit[]>;
	ping(): Promise<boolean>;
}

export function qdrantStore(o: {
	url: string;
	apiKey?: string;
	/** Nome versionado (base + hash do corpus e do modelo): mudar texto ou modelo cria outra coleção. */
	collection: string;
	base: string;
}): VectorStore {
	const client = new QdrantClient({
		url: o.url,
		apiKey: o.apiKey,
		checkCompatibility: false,
	});
	return {
		async isReady() {
			const { exists } = await client.collectionExists(o.collection);
			if (!exists) return false;
			const { points_count } = await client.getCollection(o.collection);
			return (points_count ?? 0) > 0;
		},
		async create(size) {
			if ((await client.collectionExists(o.collection)).exists)
				await client.deleteCollection(o.collection);
			await client.createCollection(o.collection, {
				vectors: { size, distance: "Cosine" },
			});
			// Remove versões antigas do mesmo corpus
			const { collections } = await client.getCollections();
			for (const c of collections) {
				if (c.name.startsWith(`${o.base}_`) && c.name !== o.collection)
					await client.deleteCollection(c.name);
			}
		},
		async upsert(chunks, vectors) {
			await client.upsert(o.collection, {
				wait: true,
				points: chunks.map((chunk, i) => ({
					id: chunk.id,
					vector: vectors[i],
					payload: chunk,
				})),
			});
		},
		async search(vector, referenceDate, k) {
			const { points } = await client.query(o.collection, {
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
		},
		async ping() {
			try {
				await client.collectionExists(o.collection);
				return true;
			} catch {
				return false;
			}
		},
	};
}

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

/** Mesma regra de vigência do Qdrant, em memória. shortcut: busca linear, serve só para corpus pequeno. */
export function memoryStore(): VectorStore {
	const points: { chunk: Chunk; vector: number[] }[] = [];
	return {
		async isReady() {
			return points.length > 0;
		},
		async create() {
			points.length = 0;
		},
		async upsert(chunks, vectors) {
			chunks.forEach((chunk, i) => {
				points.push({ chunk, vector: vectors[i] });
			});
		},
		async search(vector, referenceDate, k) {
			return points
				.filter(
					(p) =>
						p.chunk.validFrom <= referenceDate &&
						p.chunk.validTo >= referenceDate,
				)
				.map((p) => ({ chunk: p.chunk, score: cosine(vector, p.vector) }))
				.toSorted((a, b) => b.score - a.score)
				.slice(0, k);
		},
		async ping() {
			return true;
		},
	};
}
