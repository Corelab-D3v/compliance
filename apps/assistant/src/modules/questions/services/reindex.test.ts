import { describe, expect, it } from "vitest";
import type { Embedder } from "@/infra/ai/nvidia.js";
import type { Chunk } from "@/infra/corpus/parse.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { QuestionsService } from "./questions.service.js";

const chunk = (document: string): Chunk => ({
	id: `00000000-0000-0000-0000-${document.padStart(12, "0")}`,
	document,
	title: `${document} — FICTÍCIO`,
	version: "1.0",
	validFrom: 20260101,
	validTo: 99991231,
	item: "1.1",
	heading: "Regra",
	excerpt: `regra ${document}`,
	text: `regra ${document}`,
});
const corpus = (name: string) => ({ chunks: [chunk(name)], hash: name });

const service = (
	repo: MemoryChunksRepository,
	embedder: Embedder = fakeEmbedder,
) =>
	new QuestionsService({
		embedder,
		chat: fakeChat({}),
		chunksRepository: repo,
		topK: 4,
		collectionBase: "corpus",
		logger: silentLog,
	});

const searchDocs = async (repo: MemoryChunksRepository) =>
	(
		await repo.search(
			(
				await fakeEmbedder.embed(["regra"], "query")
			)[0],
			20261128,
			4,
		)
	).map((h) => h.chunk.document);

describe("QuestionsService.reindex", () => {
	it("troca a coleção só depois de indexar", async () => {
		const repo = new MemoryChunksRepository();
		await service(repo).reindex(corpus("a"));
		let release!: () => void;
		const gate = new Promise<void>((r) => {
			release = r;
		});
		const slow: Embedder = {
			model: "fake",
			embed: async (t, k) => {
				await gate;
				return fakeEmbedder.embed(t, k);
			},
		};
		const pending = service(repo, slow).reindex(corpus("b"));
		expect(await searchDocs(repo)).toEqual(["a"]);
		release();
		const res = await pending;
		expect(res.created).toBe(true);
		expect(await searchDocs(repo)).toEqual(["b"]);
	});

	it("reindex em sequência termina no corpus mais recente e apaga as coleções antigas", async () => {
		const repo = new MemoryChunksRepository();
		const s = service(repo);
		const first = s.reindex(corpus("b"));
		const second = s.reindex(corpus("c"));
		await Promise.all([first, second]);
		expect(await searchDocs(repo)).toEqual(["c"]);
		expect(repo.collections()).toHaveLength(1);
	});

	it("reindexFrom busca o corpus dentro da fila: fonte lenta antiga não sobrescreve a nova", async () => {
		const repo = new MemoryChunksRepository();
		const s = service(repo);
		// Fonte que devolve o estado atual no momento da chamada; o corpus "a" demora a chegar
		let current = "a";
		let releaseA!: () => void;
		const gateA = new Promise<void>((r) => {
			releaseA = r;
		});
		const source = async () => {
			const snapshot = current;
			if (snapshot === "a") await gateA;
			return { ...corpus(snapshot), origin: "api" as const };
		};
		const first = s.reindexFrom(source);
		await new Promise((r) => setTimeout(r, 0));
		current = "b";
		const second = s.reindexFrom(source);
		await new Promise((r) => setTimeout(r, 0));
		releaseA();
		await Promise.all([first, second]);
		expect(await searchDocs(repo)).toEqual(["b"]);
	});

	it("reindexFrom junta as chamadas que esperam na fila numa só busca", async () => {
		const s = service(new MemoryChunksRepository());
		let calls = 0;
		const source = async () => {
			calls++;
			return { ...corpus("a"), origin: "api" as const };
		};
		const first = s.reindexFrom(source);
		await new Promise((r) => setTimeout(r, 0));
		await Promise.all([first, s.reindexFrom(source), s.reindexFrom(source)]);
		expect(calls).toBe(2);
	});

	it("mesmo corpus de novo não reindexa", async () => {
		const repo = new MemoryChunksRepository();
		const s = service(repo);
		await s.reindex(corpus("a"));
		expect((await s.reindex(corpus("a"))).created).toBe(false);
	});
});
