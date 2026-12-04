import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { type Chunk, loadCorpus } from "@/infra/corpus/parse.js";
import { buildGraph } from "@/infra/graph/build.js";
import type { GraphNode } from "@/modules/insights/schemas/index.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import type { StepEvent } from "@/modules/questions/schemas/index.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { InsightsService } from "./insights.service.js";

const corpus = (dir = "corpus") => loadCorpus(path.resolve(dir));

async function setup({
	graph = true,
	dir = "corpus",
	shuffle = false,
}: {
	graph?: boolean;
	dir?: string;
	shuffle?: boolean;
} = {}) {
	const embedder = { ...fakeEmbedder, embed: vi.fn(fakeEmbedder.embed) };
	const chat = fakeChat({
		acao: "responder",
		resposta: "ok",
		citacoes: ["S1"],
	});
	const repo = new MemoryChunksRepository();
	const questions = new QuestionsService({
		embedder,
		chat,
		chunksRepository: repo,
		graphRepository: graph ? new MemoryGraphRepository() : null,
		topK: 4,
		collectionBase: "test",
		logger: silentLog,
	});
	const c = await corpus(dir);
	await questions.reindex(
		shuffle ? { ...c, chunks: c.chunks.toReversed() } : c,
	);
	const insights = new InsightsService({
		uncachedQuestionsService: questions,
		chunksRepository: repo,
		embedder,
		logger: silentLog,
	});
	return { insights, questions, embedder, chat, chunks: c.chunks };
}

const find = (chunks: Chunk[], document: string, item: string) =>
	chunks.find((c) => c.document === document && c.item === item) as Chunk;

describe("InsightsService.graph", () => {
	it("nós dos quatro tipos, ids únicos, arestas entre nós existentes e sem texto", async () => {
		const { insights, chunks } = await setup();
		const g = await insights.graph("2026-10-28");
		const ids = g.nodes.map((n) => n.id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(new Set(g.nodes.map((n) => n.tipo))).toEqual(
			new Set(["documento", "versao", "item", "conceito"]),
		);
		expect(g.nodes.filter((n) => n.tipo === "item")).toHaveLength(
			chunks.length,
		);
		const known = new Set(ids);
		for (const e of g.edges) {
			expect(known.has(e.de)).toBe(true);
			expect(known.has(e.para)).toBe(true);
		}
		expect(JSON.stringify(g)).not.toContain(chunks[0].excerpt);
	});

	it("vigência na data: 7.2 do regulamento v1 antes de 01/10/2026, v2 depois", async () => {
		const { insights, chunks } = await setup();
		const v1 = find(chunks, "regulamento-v1.md", "7.2").id;
		const v2 = find(chunks, "regulamento-v2.md", "7.2").id;
		const at = async (date: string) =>
			new Map((await insights.graph(date)).nodes.map((n) => [n.id, n]));
		const before = await at("2026-09-15");
		const after = await at("2026-10-28");
		expect([before.get(v1)?.vigente, before.get(v2)?.vigente]).toEqual([
			true,
			false,
		]);
		expect([after.get(v1)?.vigente, after.get(v2)?.vigente]).toEqual([
			false,
			true,
		]);
		const version = after.get("regulamento-v1.md") as GraphNode;
		expect(version).toMatchObject({
			tipo: "versao",
			validTo: "2026-09-30",
			vigente: false,
		});
		expect(after.get("regulamento-v2.md")?.validTo).toBeUndefined();
		expect(after.get(v2)).toMatchObject({
			documento: "regulamento-v2.md",
			item: "7.2",
		});
	});
});

describe("InsightsService.item", () => {
	it("texto completo, quem ele cita e quem o cita", async () => {
		const { insights, chunks } = await setup();
		const cita = buildGraph(chunks).arestas.find(
			(e) => e.tipo === "CITA" && chunks.some((c) => c.id === e.para),
		);
		if (!cita) throw new Error("corpus sem remissão entre itens");
		const from = await insights.item(cita.de);
		const to = await insights.item(cita.para);
		expect(from.texto).toBe(chunks.find((c) => c.id === cita.de)?.excerpt);
		expect(from.cita.map((n) => n.id)).toContain(cita.para);
		expect(to.citadoPor.map((n) => n.id)).toContain(cita.de);
	});

	it("id desconhecido é 404", async () => {
		const { insights } = await setup();
		await expect(insights.item("nao-existe")).rejects.toMatchObject({
			statusCode: 404,
		});
	});
});

describe("InsightsService.vectorMap", () => {
	it("um ponto por trecho e as mesmas coordenadas para a mesma coleção, em qualquer ordem de carga", async () => {
		const a = await setup();
		const b = await setup({ shuffle: true });
		const mapA = await a.insights.vectorMap();
		expect(mapA.points).toHaveLength(a.chunks.length);
		expect((await b.insights.vectorMap()).points).toEqual(mapA.points);
	});

	it("recalcula quando a coleção muda (reindexação)", async () => {
		const { insights, questions } = await setup();
		const first = await insights.vectorMap();
		const other = await corpus("eval/corpus-futuro");
		await questions.reindex(other);
		const second = await insights.vectorMap();
		expect(second.collection).not.toBe(first.collection);
		expect(second.points).toHaveLength(other.chunks.length);
	});

	it("antes de indexar é 503", async () => {
		const insights = new InsightsService({
			uncachedQuestionsService: new QuestionsService({
				embedder: fakeEmbedder,
				chat: null,
				chunksRepository: new MemoryChunksRepository(),
				topK: 4,
				collectionBase: "t",
				logger: silentLog,
			}),
			chunksRepository: new MemoryChunksRepository(),
			embedder: fakeEmbedder,
			logger: silentLog,
		});
		await expect(insights.vectorMap()).rejects.toMatchObject({
			statusCode: 503,
		});
	});
});

describe("InsightsService.trace", () => {
	const question =
		"Qual o prazo do item 7.2 do regulamento para pedir resgate?";

	it("a fusão é a mesma lista que o ask mandaria ao modelo, sem chamar o chat", async () => {
		const { insights, questions, embedder, chat } = await setup();
		embedder.embed.mockClear(); // a indexação também embeda
		const t = await insights.trace({
			question,
			referenceDate: "2026-10-28",
			conversationId: "00000000-0000-4000-8000-000000000000",
		});
		expect(chat.calls).toHaveLength(0);
		expect(embedder.embed).toHaveBeenCalledTimes(1);
		expect(t.mode.graphRag).toBe("on");
		expect(t.mentions.items).toContainEqual({
			numero: "7.2",
			documento: "regulamento",
		});
		expect(t.mentions.concepts).toContain("resgate");
		expect(t.graph.length).toBeGreaterThan(0);
		expect(t.vector).toHaveLength(4);
		expect(t.fused.map((f) => f.rank)).toEqual([1, 2, 3, 4]);

		const steps: StepEvent[] = [];
		await questions.ask({ question, referenceDate: "2026-10-28" }, (s) =>
			steps.push(s),
		);
		const retrieval = steps.find((s) => s.event === "retrieval");
		if (retrieval?.event !== "retrieval") throw new Error("sem retrieval");
		expect(t.fused.map((f) => [f.documento, f.item, f.via, f.score])).toEqual(
			retrieval.data.hits.map((h) => [h.document, h.item, h.via, h.score]),
		);
	});

	it("vetor e grafo separados: posição, RRF de cada lado, grau, amortecimento e motivos", async () => {
		const { insights } = await setup();
		const t = await insights.trace({ question, referenceDate: "2026-10-28" });
		for (const f of t.fused) {
			const sum = (f.vector?.rrf ?? 0) + (f.graph?.rrf ?? 0);
			expect(f.rrfScore).toBeCloseTo(sum);
			expect(f.origin).toBe(
				f.vector && f.graph ? "ambos" : f.vector ? "vetor" : "grafo",
			);
			expect(f.via).toBe(f.vector ? "vetor" : "grafo");
			if (f.vector) expect(f.vector.score).toBe(f.score);
		}
		// O item pedido pelo número vem do grafo com o motivo ITEM e sem amortecer
		const asked = t.fused.find(
			(f) => f.documento === "regulamento-v2.md" && f.item === "7.2",
		);
		expect(asked?.graph?.reasons.map((r) => r.tipo)).toContain("ITEM");
		expect(asked?.graph?.damping).toBe(1);
		expect(asked?.graph?.degree).toBeGreaterThan(0);
		// Salto CITA com rótulo legível do item de origem
		const hop = t.graph
			.flatMap((g) => g.reasons)
			.find((r) => r.tipo === "CITA");
		expect(hop?.rotulo).toMatch(/^[\w-]+\.md#[\d.]+$/);
		// A v1 pontuou pelo número e ficou fora pela vigência
		expect(
			t.graphDropped.find(
				(d) => d.documento === "regulamento-v1.md" && d.item === "7.2",
			)?.reason,
		).toBe("vigencia");
		expect(t.fusion).toMatchObject({ rrfK: 60, graphRag: true });
	});

	it("datas citadas voltam em ISO", async () => {
		const { insights } = await setup();
		const t = await insights.trace({
			question: "O que mudou em 01/10/2026 no regulamento?",
			referenceDate: "2026-10-28",
		});
		expect(t.mentions.dates).toEqual(["2026-10-01"]);
	});

	it("com GRAPH_RAG=off: modo off, sem grafo, fusão = vetor", async () => {
		const { insights } = await setup({ graph: false });
		const t = await insights.trace({ question, referenceDate: "2026-10-28" });
		expect(t.mode.graphRag).toBe("off");
		expect(t.graph).toEqual([]);
		expect(t.fused.map((f) => f.id)).toEqual(t.vector.map((v) => v.id));
		expect(t.fused.every((f) => f.via === "vetor")).toBe(true);
		expect(t.fused.every((f) => f.origin === "vetor" && !f.graph)).toBe(true);
		expect(t.graphDropped).toEqual([]);
		expect(t.fusion.graphRag).toBe(false);
	});
});
