import path from "node:path";
import { describe, expect, it } from "vitest";
import { withoutDocuments } from "@/evaluation/bases.js";
import { type Chunk, loadCorpus } from "@/infra/corpus/parse.js";
import { buildGraph, citedByCount, type Graph } from "@/infra/graph/build.js";
import { extractMentions } from "@/infra/graph/extract.js";
import { documentKey } from "@/infra/graph/vocabulary.js";
import type { Hit } from "@/modules/questions/interfaces/chunks.repository.interface.js";
import type { IGraphRepository } from "@/modules/questions/interfaces/graph.repository.interface.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import type { StepEvent } from "@/modules/questions/schemas/index.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import perguntas from "../../../../eval/perguntas.json" with { type: "json" };
import {
	DEFAULT_FUSION,
	fuse,
	fuseRows,
	graphRank,
	hybridRetrieve,
} from "./graph-retrieval.js";
import { QuestionsService } from "./questions.service.js";

const corpus = (dir: string) => loadCorpus(path.resolve(dir));

/** Grafo em memória de um corpus e uma função que devolve "arquivo#item" do ranking. */
const ranker = async (dir: string) => {
	const { chunks } = await corpus(dir);
	const graph = new MemoryGraphRepository();
	await graph.save("g", buildGraph(chunks));
	graph.use("g");
	const docs = [...new Set(chunks.map((c) => documentKey(c.title)))];
	const name = (id: string) => {
		const c = chunks.find((x) => x.id === id) as Chunk;
		return `${c.document}#${c.item}`;
	};
	return async (question: string, date: number, k = 4) =>
		(
			await graphRank(graph, extractMentions(question, docs), date, k)
		).ranked.map((r) => name(r.id));
};

describe("graphRank: vigência na data de referência", () => {
	it("prazo de resgate: v1 antes de 01/10/2026, v2 depois, nunca as duas", async () => {
		const rank = await ranker("corpus");
		const before = await rank("Qual o prazo para pedir resgate?", 20260915);
		const after = await rank("Qual o prazo para pedir resgate?", 20261028);
		expect(before).toContain("regulamento-v1.md#7.2");
		expect(before.join()).not.toContain("regulamento-v2.md");
		expect(after).toContain("regulamento-v2.md#7.2");
		expect(after.join()).not.toContain("regulamento-v1.md");
	});

	it("documento futuro: v3 fora em 2026-10-28 e dentro em 2027-02-10", async () => {
		const rank = await ranker("eval/corpus-futuro");
		const q = "Qual o prazo mínimo para pedir resgate?";
		const before = await rank(q, 20261028);
		const after = await rank(q, 20270210);
		expect(before).toContain("regulamento-v2.md#7.2");
		expect(before.join()).not.toContain("regulamento-v3.md");
		expect(after).toContain("regulamento-v3.md#7.2");
		expect(after.join()).not.toContain("regulamento-v2.md");
	});

	it("data citada na pergunta aponta a versão que começou nela, sem trocar a data de referência", async () => {
		const rank = await ranker("corpus");
		const changed = await rank("O que mudou em 01/10/2026?", 20261028, 10);
		expect(changed).toEqual(
			expect.arrayContaining([
				"regulamento-v2.md#2.2",
				"regulamento-v2.md#7.2",
			]),
		);
		// Na data de referência antiga a v2 não vale: nada dela sai
		const old = await rank("O que mudou em 01/10/2026?", 20260915, 10);
		expect(old.join()).not.toContain("regulamento-v2.md");
	});

	it("FAQ x regulamento: o item que declara a prioridade (PREVALECE_SOBRE) vem primeiro", async () => {
		const rank = await ranker("corpus");
		const ranked = await rank(
			"A FAQ e o regulamento dizem coisas diferentes. Qual vale?",
			20261028,
		);
		expect(ranked[0]).toBe("regulamento-v2.md#9.1");
	});

	it("remissão: a FAQ que aponta o prazo leva ao 7.2 do regulamento (CITA)", async () => {
		const rank = await ranker("corpus");
		expect(await rank("Onde consulto o prazo de resgate?", 20261028)).toContain(
			"regulamento-v2.md#7.2",
		);
	});

	it("documentos para o cadastro: o 3.1 da KYC vem primeiro (antes ficava atrás do 3.5 e do 3.6)", async () => {
		const rank = await ranker("corpus");
		expect(
			(
				await rank("Quais documentos preciso enviar para o cadastro?", 20261204)
			)[0],
		).toBe("kyc-v1.md#3.1");
	});

	it("sem nada que o grafo reconheça, devolve vazio", async () => {
		const rank = await ranker("corpus");
		expect(
			await rank("Qual a idade mínima para participar?", 20261028),
		).toEqual([]);
	});
});

describe("fuse (RRF)", () => {
	const hit = (id: string, score = 0.5): Hit => ({
		chunk: { id } as Chunk,
		score,
	});
	const ids = (hits: Hit[]) => hits.map((h) => h.chunk.id);

	it("listas disjuntas se alternam, vetor primeiro no empate", () => {
		const out = fuse(
			[hit("a"), hit("b"), hit("c"), hit("d")],
			[hit("x"), hit("y")],
			4,
			{ graphWeight: 1, maxInserts: null },
		);
		expect(ids(out)).toEqual(["a", "x", "b", "y"]);
		expect(out.map((h) => h.via)).toEqual(["vetor", "grafo", "vetor", "grafo"]);
	});

	it("o que as duas trazem sobe; mantém o cosseno como score", () => {
		const out = fuse([hit("a"), hit("b", 0.3)], [hit("b", 0.3)], 2);
		expect(ids(out)).toEqual(["b", "a"]);
		expect(out[0]).toMatchObject({ score: 0.3, via: "vetor" });
	});

	const vector = [hit("a"), hit("b"), hit("c"), hit("d")];

	it("grafo vazio: o vetor idêntico, na mesma ordem", () => {
		expect(ids(fuse(vector, [], 4))).toEqual(["a", "b", "c", "d"]);
	});

	it("limite de inserções: o que só o grafo trouxe entra até o limite; a vaga volta ao vetor", () => {
		const { rows, cut } = fuseRows(vector, [hit("x"), hit("y")], 4, {
			graphWeight: 1,
			maxInserts: 1,
		});
		expect(ids(rows.map((r) => r.hit))).toEqual(["a", "x", "b", "c"]);
		expect(rows.map((r) => r.inserted)).toEqual([false, true, false, false]);
		expect(cut.map((c) => [c.hit.chunk.id, c.reason])).toEqual([
			["y", "limite_de_insercoes"],
			["d", "fusao"],
		]);
		const none = fuse(vector, [hit("x"), hit("y")], 4, {
			graphWeight: 1,
			maxInserts: 0,
		});
		expect(ids(none)).toEqual(["a", "b", "c", "d"]);
	});

	it("peso do grafo abaixo do vetor: reordena o que os dois trazem e não insere", () => {
		const { rows } = fuseRows(vector, [hit("c"), hit("x")], 4, {
			graphWeight: 0.9,
			maxInserts: null,
		});
		expect(ids(rows.map((r) => r.hit))).toEqual(["c", "a", "b", "d"]);
		expect(rows[0]).toMatchObject({
			origin: "ambos",
			vector: { rank: 3, rrf: 1 / 63 },
			graph: { rank: 1, rrf: 0.9 / 61 },
			score: 1 / 63 + 0.9 / 61,
		});
	});
});

describe("graphRank: amortecimento de nó muito citado", () => {
	// hub citado por 5 itens que falam do conceito; alvo tem o conceito no título
	const item = (id: string, numero: string) => ({
		id,
		documento: "regulamento",
		arquivo: "regulamento-v1.md",
		numero,
		validFrom: 20260101,
		validTo: 99991231,
	});
	const citers = ["c1", "c2", "c3", "c4", "c5"];
	const graph: Graph = {
		documentos: [{ id: "regulamento", titulo: "Regulamento" }],
		versoes: [],
		itens: [
			item("hub", "7.2"),
			item("alvo", "3.1"),
			...citers.map((c, i) => item(c, `5.${i}`)),
		],
		conceitos: [{ id: "taxa", peso: 1 }],
		arestas: [
			{ tipo: "TRATA_DE", de: "alvo", para: "taxa", titulo: true },
			...citers.flatMap((c) => [
				{ tipo: "TRATA_DE" as const, de: c, para: "taxa", titulo: false },
				{ tipo: "CITA" as const, de: c, para: "hub" },
			]),
		],
	};
	const rank = async (hubDamping: number, items: { numero: string }[] = []) => {
		const repo = new MemoryGraphRepository();
		await repo.save("g", graph);
		repo.use("g");
		const mentions = { concepts: ["taxa"], documents: [], items, dates: [] };
		return graphRank(repo, mentions, 20261028, 3, {
			citedBy: citedByCount(graph),
			hubDamping,
		});
	};

	it("sem amortecimento o hub vence; com amortecimento o item do conceito volta ao topo", async () => {
		const off = await rank(0);
		expect(off.ranked[0]).toMatchObject({ id: "hub", degree: 5, damping: 1 });
		const on = await rank(1);
		expect(on.ranked[0].id).toBe("alvo");
		const hub = [...on.ranked, ...on.dropped].find((r) => r.id === "hub");
		expect(hub?.damping).toBeCloseTo(1 / (1 + Math.log(6)));
		// Um motivo por item que o cita
		expect(hub?.reasons.map((r) => `${r.tipo}:${r.de}`)).toEqual(
			citers.map((c) => `CITA:${c}`),
		);
	});

	it("item pedido pelo número não é amortecido", async () => {
		const { ranked } = await rank(1, [{ numero: "7.2" }]);
		expect(ranked[0]).toMatchObject({ id: "hub", damping: 1 });
		expect(ranked[0].reasons.map((r) => r.tipo)).toContain("ITEM");
	});

	it("o que pontuou e ficou fora do top-k sai em dropped com o motivo", async () => {
		const { ranked, dropped } = await rank(0);
		expect(ranked).toHaveLength(3);
		expect(dropped.every((d) => ["top_k", "minimo"].includes(d.reason))).toBe(
			true,
		);
		expect(ranked.length + dropped.length).toBe(graph.itens.length);
	});
});

describe("hybridRetrieve com o grafo desligado", () => {
	it("devolve exatamente a busca vetorial, com qualquer calibração", async () => {
		const { chunks } = await corpus("corpus");
		const repo = new MemoryChunksRepository();
		await repo.create("c");
		await repo.upsert(
			"c",
			chunks,
			await fakeEmbedder.embed(
				chunks.map((c) => c.text),
				"passage",
			),
		);
		repo.use("c");
		const [vector] = await fakeEmbedder.embed(
			["Qual o prazo para pedir resgate?"],
			"query",
		);
		const plain = await repo.search(vector, 20261028, 4);
		for (const fusion of [
			DEFAULT_FUSION,
			{ graphWeight: 0.5, maxInserts: 0, hubDamping: 2 },
		]) {
			const t = await hybridRetrieve(
				{ repo, graph: null, documents: [], fusion, topK: 4, log: silentLog },
				"Qual o prazo para pedir resgate?",
				vector,
				20261028,
			);
			expect(t.fused).toEqual(plain);
			expect(t.graphUsed).toBe(false);
		}
	});
});

// --- Recuperação híbrida no QuestionsService, com embedding falso (sem NVIDIA) ---

const questions = perguntas as (Omit<
	(typeof perguntas)[number],
	"fonte" | "item"
> & {
	fonte: string | null;
	item: string | null;
	base?: string;
	sem_documentos?: string[];
	fontes_todas?: string[][];
})[];

const mount = async (
	chunks: { chunks: Chunk[]; hash: string },
	graphRepository: IGraphRepository | null,
) => {
	const service = new QuestionsService({
		embedder: fakeEmbedder,
		chat: fakeChat({ acao: "responder", resposta: "ok", citacoes: ["S1"] }),
		chunksRepository: new MemoryChunksRepository(),
		graphRepository,
		topK: 4,
		collectionBase: "corpus",
		logger: silentLog,
	});
	await service.reindex(chunks);
	return async (question: string, referenceDate: string) => {
		let hits: Extract<StepEvent, { event: "retrieval" }>["data"]["hits"] = [];
		const res = await service.ask({ question, referenceDate }, (s) => {
			if (s.event === "retrieval") hits = s.data.hits;
		});
		// O `config` diz se o grafo estava ligado: difere entre os modos de propósito
		return { res: { ...res, config: undefined }, hits };
	};
};

const bases: Record<string, string> = {
	oficial: "corpus",
	conflito: "eval/corpus-conflito",
};
const baseOf = async (id: string) => {
	const q = questions.find((x) => x.id === id);
	if (!q) throw new Error(id);
	const c = withoutDocuments(
		await corpus(bases[q.base ?? "oficial"]),
		q.sem_documentos,
	);
	return {
		q,
		vector: await mount(c, null),
		hybrid: await mount(c, new MemoryGraphRepository()),
	};
};

describe("QuestionsService com grafo: traz o item que o vetor puro (embedding falso) não traz", () => {
	// N03 saiu com o limite de 1 inserção: com o embedding falso, o 7.2 ocupa a vaga antes da taxa 2.3
	// (com o embedding real o vetor já traz o 2.3; ver a calibração no README)
	it.each(["Q01", "Q03", "Q08", "N01", "N10"])("%s", async (id) => {
		const { q, vector, hybrid } = await baseOf(id);
		const found = (hits: { document: string; item: string }[]) =>
			hits.some((h) => h.document === q.fonte && h.item === q.item);
		const v = await vector(q.pergunta, q.data_referencia);
		const h = await hybrid(q.pergunta, q.data_referencia);
		expect(found(v.hits)).toBe(false);
		expect(found(h.hits)).toBe(true);
		expect(h.hits).toHaveLength(4);
		expect(
			h.hits.find((x) => x.document === q.fonte && x.item === q.item)?.via,
		).toBe("grafo");
	});
});

describe("QuestionsService com grafo: garantias", () => {
	it("C01 (conflito): os dois trechos em conflito continuam no top-k", async () => {
		const { q, hybrid } = await baseOf("C01");
		const { hits } = await hybrid(q.pergunta, q.data_referencia);
		for (const [doc, item] of q.fontes_todas ?? [])
			expect(hits.some((h) => h.document === doc && h.item === item)).toBe(
				true,
			);
	});

	it("R01 (sem a tabela de taxas): nada de taxas é recuperado", async () => {
		const { q, hybrid } = await baseOf("R01");
		const { hits } = await hybrid(q.pergunta, q.data_referencia);
		expect(hits.length).toBeGreaterThan(0);
		expect(hits.map((h) => h.document)).not.toContain("taxas-v1.md");
	});

	it("pergunta sem menção para o grafo: mesmo resultado do modo desligado", async () => {
		const { q, vector, hybrid } = await baseOf("Q12");
		const v = await vector(q.pergunta, q.data_referencia);
		const h = await hybrid(q.pergunta, q.data_referencia);
		expect(h).toEqual(v);
	});

	it("só trechos vigentes chegam ao modelo, com ou sem grafo", async () => {
		const { vector, hybrid } = await baseOf("Q01");
		for (const ask of [vector, hybrid]) {
			const { hits } = await ask(
				"Recebi um documento antigo dizendo 60 dias.",
				"2026-10-28",
			);
			expect(hits.map((h) => h.document)).not.toContain("regulamento-v1.md");
		}
	});

	it("grafo fora do ar: cai para a busca vetorial, sem encaminhar por erro", async () => {
		const official = await corpus("corpus");
		const broken = new MemoryGraphRepository();
		broken.conceptItems = async () => {
			throw new Error("AGE fora");
		};
		const ask = await mount(official, broken);
		const plain = await mount(official, null);
		const q = "Posso pedir resgate antes de 30 dias?";
		const a = await ask(q, "2026-10-28");
		expect(a.res.reason).toBe("answered");
		expect(a).toEqual(await plain(q, "2026-10-28"));
	});

	it("falha ao gravar o grafo não impede a indexação", async () => {
		const broken = new MemoryGraphRepository();
		broken.save = async () => {
			throw new Error("AGE fora");
		};
		const ask = await mount(await corpus("corpus"), broken);
		expect(
			(await ask("Qual a taxa fixa de uma aquisição?", "2026-10-28")).res
				.reason,
		).toBe("answered");
	});
});
