import type { QdrantClient } from "@qdrant/js-client-rest";
import type { IMemoryRepository } from "@/modules/memory/interfaces/memory.repository.interface.js";
import type { MemoryItem } from "@/modules/memory/schemas/index.js";

type Payload = MemoryItem & { uid: string };

const byUid = (uid: string) => ({ key: "uid", match: { value: uid } });

/**
 * Qdrant, coleção `<QDRANT_COLLECTION>-memoria-fatos`: o hífen a deixa fora do `prune` do corpus, que
 * apaga `<base>_*`. Criada na primeira gravação, com o tamanho do vetor do embedder do corpus.
 * A coleção antiga `<base>-memoria` (um resumo por pergunta) é apagada no primeiro uso: sem isso
 * ela ficaria fora do alcance de "apagar tudo" e do `DELETE /me`.
 * shortcut: trocar AI_EMBED_MODEL por um de outra dimensão faz gravar e buscar falharem (a memória
 * some em silêncio); se acontecer, versionar o nome da coleção pelo modelo.
 */
export class MemoryRepository implements IMemoryRepository {
	private qdrant: QdrantClient;
	private name: string;
	private legacy: string;
	private ready: Promise<void> | null = null;
	private legacyGone: Promise<void> | null = null;

	constructor({
		qdrant,
		collectionBase,
	}: { qdrant: QdrantClient; collectionBase: string }) {
		this.qdrant = qdrant;
		this.name = `${collectionBase}-memoria-fatos`;
		this.legacy = `${collectionBase}-memoria`;
	}

	/** Uma vez por processo; falha não quebra nada (tenta de novo na próxima chamada). */
	private dropLegacy() {
		this.legacyGone ??= (async () => {
			if ((await this.qdrant.collectionExists(this.legacy)).exists)
				await this.qdrant.deleteCollection(this.legacy);
		})().catch(() => {
			this.legacyGone = null;
		});
		return this.legacyGone;
	}

	private async exists() {
		await this.dropLegacy();
		return (await this.qdrant.collectionExists(this.name)).exists;
	}

	private ensure(size: number) {
		this.ready ??= (async () => {
			if (await this.exists()) return;
			await this.qdrant.createCollection(this.name, {
				vectors: { size, distance: "Cosine" },
			});
			for (const field of ["uid"])
				await this.qdrant.createPayloadIndex(this.name, {
					field_name: field,
					field_schema: "keyword",
					wait: true,
				});
		})().catch((error) => {
			this.ready = null;
			throw error;
		});
		return this.ready;
	}

	async add(uid: string, memory: MemoryItem, vector: number[]) {
		await this.ensure(vector.length);
		const payload: Payload = { ...memory, uid };
		await this.qdrant.upsert(this.name, {
			wait: true,
			points: [{ id: memory.id, vector, payload }],
		});
	}

	async search(uid: string, vector: number[], k: number) {
		if (!(await this.exists())) return [];
		const { points } = await this.qdrant.query(this.name, {
			query: vector,
			limit: k,
			with_payload: true,
			filter: { must: [byUid(uid)] },
		});
		return points.map((p) => {
			const m = p.payload as unknown as Payload;
			return {
				id: m.id,
				key: m.key,
				text: m.text,
				createdAt: m.createdAt,
				score: p.score,
			};
		});
	}

	async list(uid: string) {
		if (!(await this.exists())) return [];
		const items: MemoryItem[] = [];
		let offset: string | number | undefined;
		do {
			const page = await this.qdrant.scroll(this.name, {
				filter: { must: [byUid(uid)] },
				limit: 256,
				with_payload: true,
				with_vector: false,
				...(offset !== undefined && { offset }),
			});
			for (const p of page.points) {
				const { uid: _, ...m } = p.payload as unknown as Payload;
				items.push(m);
			}
			offset = (page.next_page_offset ?? undefined) as
				| string
				| number
				| undefined;
		} while (offset !== undefined);
		return items.toSorted((a, b) => b.createdAt.localeCompare(a.createdAt));
	}

	private async remove(filter: { must: object[] }) {
		if (!(await this.exists())) return 0;
		const { count } = await this.qdrant.count(this.name, {
			filter,
			exact: true,
		});
		if (count) await this.qdrant.delete(this.name, { wait: true, filter });
		return count;
	}

	deleteAll(uid: string) {
		return this.remove({ must: [byUid(uid)] });
	}

	deleteOne(uid: string, id: string) {
		// O uid junto: id de outra pessoa não apaga nada
		return this.remove({ must: [{ has_id: [id] }, byUid(uid)] });
	}
}
