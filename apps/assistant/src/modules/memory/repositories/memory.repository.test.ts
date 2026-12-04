import type { QdrantClient } from "@qdrant/js-client-rest";
import { describe, expect, it, vi } from "vitest";
import { MemoryRepository } from "./memory.repository.js";

const fakeQdrant = (exists = true, legacy = false) => ({
	collectionExists: vi.fn(async (name: string) => ({
		exists: name === "corpus-memoria" ? legacy : exists,
	})),
	createCollection: vi.fn(async () => true),
	deleteCollection: vi.fn(async () => true),
	createPayloadIndex: vi.fn(async () => ({})),
	upsert: vi.fn(async () => ({})),
	query: vi.fn(async () => ({
		points: [
			{
				score: 0.8,
				payload: {
					uid: "user-1",
					id: "m1",
					key: "perfil_investidor",
					text: "conservador",
					createdAt: "2026-12-03T12:00:00.000Z",
					conversationId: "c1",
				},
			},
		],
	})),
	scroll: vi.fn(async () => ({
		points: [
			{
				payload: {
					uid: "user-1",
					id: "m1",
					key: "objetivo",
					text: "t1",
					createdAt: "2026-12-01T00:00:00.000Z",
					conversationId: null,
				},
			},
			{
				payload: {
					uid: "user-1",
					id: "m2",
					key: "prazo",
					text: "t2",
					createdAt: "2026-12-03T00:00:00.000Z",
					conversationId: null,
				},
			},
		],
		next_page_offset: null,
	})),
	count: vi.fn(async () => ({ count: 2 })),
	delete: vi.fn(async () => ({})),
});
const repoWith = (q: ReturnType<typeof fakeQdrant>) =>
	new MemoryRepository({
		qdrant: q as unknown as QdrantClient,
		collectionBase: "corpus",
	});
const UID = { key: "uid", match: { value: "user-1" } };

describe("MemoryRepository (Qdrant)", () => {
	it("coleção própria, fora do prune do corpus (corpus_*), com índice de uid", async () => {
		const q = fakeQdrant(false);
		await repoWith(q).add(
			"user-1",
			{
				id: "m1",
				key: "perfil_investidor",
				text: "t",
				createdAt: "2026-12-03T00:00:00.000Z",
				conversationId: null,
			},
			[0.1, 0.2, 0.3],
		);
		expect(q.createCollection).toHaveBeenCalledWith("corpus-memoria-fatos", {
			vectors: { size: 3, distance: "Cosine" },
		});
		expect(q.createPayloadIndex).toHaveBeenCalledWith(
			"corpus-memoria-fatos",
			expect.objectContaining({ field_name: "uid", field_schema: "keyword" }),
		);
		expect("corpus-memoria-fatos".startsWith("corpus_")).toBe(false);
		expect(q.deleteCollection).not.toHaveBeenCalled();
		const [, { points }] = q.upsert.mock.calls[0] as unknown as [
			string,
			{ points: { id: string; payload: { uid: string } }[] },
		];
		expect(points[0]).toMatchObject({ id: "m1", payload: { uid: "user-1" } });
	});

	it("a coleção antiga (resumo por pergunta) é apagada uma vez, no primeiro uso", async () => {
		const q = fakeQdrant(true, true);
		const repo = repoWith(q);
		await repo.list("user-1");
		await repo.deleteAll("user-1");
		expect(q.deleteCollection).toHaveBeenCalledTimes(1);
		expect(q.deleteCollection).toHaveBeenCalledWith("corpus-memoria");
	});

	it("busca filtrada por uid no próprio Qdrant", async () => {
		const q = fakeQdrant();
		const found = await repoWith(q).search("user-1", [1, 0], 3);
		expect(q.query).toHaveBeenCalledWith("corpus-memoria-fatos", {
			query: [1, 0],
			limit: 3,
			with_payload: true,
			filter: { must: [UID] },
		});
		expect(found).toEqual([
			{
				id: "m1",
				key: "perfil_investidor",
				text: "conservador",
				createdAt: "2026-12-03T12:00:00.000Z",
				score: 0.8,
			},
		]);
	});

	it("lista filtrando pelo uid, sem devolver o uid, mais recentes primeiro", async () => {
		const q = fakeQdrant();
		const items = await repoWith(q).list("user-1");
		expect(q.scroll).toHaveBeenCalledWith(
			"corpus-memoria-fatos",
			expect.objectContaining({ filter: { must: [UID] }, with_vector: false }),
		);
		expect(items.map((i) => i.id)).toEqual(["m2", "m1"]);
		expect(JSON.stringify(items)).not.toContain("uid");
	});

	it("apagar tudo filtra pelo uid; apagar uma exige id E uid", async () => {
		const q = fakeQdrant();
		const repo = repoWith(q);
		expect(await repo.deleteAll("user-1")).toBe(2);
		expect(q.delete).toHaveBeenLastCalledWith("corpus-memoria-fatos", {
			wait: true,
			filter: { must: [UID] },
		});
		q.count.mockResolvedValueOnce({ count: 0 });
		expect(await repo.deleteOne("user-1", "m-de-outro")).toBe(0);
		expect(q.count).toHaveBeenLastCalledWith("corpus-memoria-fatos", {
			exact: true,
			filter: { must: [{ has_id: ["m-de-outro"] }, UID] },
		});
		expect(q.delete).toHaveBeenCalledTimes(1);
	});

	it("sem coleção ainda: nada a buscar, listar ou apagar", async () => {
		const q = fakeQdrant(false);
		const repo = repoWith(q);
		expect(await repo.search("user-1", [1], 3)).toEqual([]);
		expect(await repo.list("user-1")).toEqual([]);
		expect(await repo.deleteAll("user-1")).toBe(0);
		expect(q.query).not.toHaveBeenCalled();
	});
});
