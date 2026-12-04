import path from "node:path";
import { describe, expect, it } from "vitest";
import { type Chunk, loadCorpus } from "@/infra/corpus/parse.js";
import { buildGraph, type Edge, graphName } from "./build.js";
import { conceptsIn, tokens } from "./vocabulary.js";

const load = async (dir: string) => {
	const { chunks } = await loadCorpus(path.resolve(dir));
	const graph = buildGraph(chunks);
	const id = (document: string, item: string) =>
		(chunks.find((c) => c.document === document && c.item === item) as Chunk)
			.id;
	const has = (tipo: Edge["tipo"], de: string, para: string) =>
		graph.arestas.some(
			(e) => e.tipo === tipo && e.de === de && e.para === para,
		);
	return { chunks, graph, id, has };
};

describe("buildGraph (corpus oficial)", async () => {
	const { chunks, graph, id, has } = await load("corpus");

	it("cada ITEM tem o mesmo id do trecho no banco vetorial", () => {
		expect(graph.itens.map((i) => i.id).toSorted()).toEqual(
			chunks.map((c) => c.id).toSorted(),
		);
	});

	it("DOCUMENTO -TEM-> VERSAO -CONTEM-> ITEM; v1 e v2 são o mesmo documento", () => {
		expect(has("TEM", "regulamento", "regulamento-v1.md")).toBe(true);
		expect(has("TEM", "regulamento", "regulamento-v2.md")).toBe(true);
		expect(
			has("CONTEM", "regulamento-v2.md", id("regulamento-v2.md", "7.2")),
		).toBe(true);
		expect(graph.documentos.map((d) => d.id)).toHaveLength(7);
	});

	it("VERSAO -SUBSTITUI-> VERSAO pela vigência", () => {
		expect(has("SUBSTITUI", "regulamento-v2.md", "regulamento-v1.md")).toBe(
			true,
		);
		expect(has("SUBSTITUI", "regulamento-v1.md", "regulamento-v2.md")).toBe(
			false,
		);
	});

	it("ITEM -ALTERA-> ITEM só onde o texto mudou entre as versões (2.2, 7.2 e o 1.1 ampliado)", () => {
		const altered = graph.arestas
			.filter((e) => e.tipo === "ALTERA")
			.map((e) => graph.itens.find((i) => i.id === e.de)?.numero)
			.toSorted();
		expect(altered).toEqual(["1.1", "2.2", "7.2"]);
		expect(
			has(
				"ALTERA",
				id("regulamento-v2.md", "7.2"),
				id("regulamento-v1.md", "7.2"),
			),
		).toBe(true);
	});

	it("ITEM -CITA-> ITEM pelas remissões, no próprio documento ou no citado", () => {
		// "No item 7.2 do regulamento": as duas versões; a vigência escolhe na consulta
		expect(
			has("CITA", id("faq-v1.md", "4.2"), id("regulamento-v2.md", "7.2")),
		).toBe(true);
		expect(
			has("CITA", id("faq-v1.md", "4.2"), id("regulamento-v1.md", "7.2")),
		).toBe(true);
		// "observado o prazo do item 7.2": o próprio documento
		expect(
			has(
				"CITA",
				id("regulamento-v2.md", "7.1"),
				id("regulamento-v2.md", "7.2"),
			),
		).toBe(true);
		expect(has("CITA", id("kyc-v1.md", "3.3"), id("kyc-v1.md", "3.1"))).toBe(
			true,
		);
		// "item 1.4 da política de perfil do investidor" e "termo de ciência de riscos, item 1.5"
		expect(
			has(
				"CITA",
				id("termo-riscos-v1.md", "1.5"),
				id("perfil-investidor-v1.md", "1.4"),
			),
		).toBe(true);
		expect(
			has(
				"CITA",
				id("perfil-investidor-v1.md", "1.4"),
				id("termo-riscos-v1.md", "1.5"),
			),
		).toBe(true);
		expect(
			has(
				"CITA",
				id("comunicacoes-v1.md", "1.5"),
				id("regulamento-v2.md", "8.1"),
			),
		).toBe(true);
		// O 1.5 do termo não é o 1.5 da política de comunicações
		expect(
			has(
				"CITA",
				id("perfil-investidor-v1.md", "1.4"),
				id("comunicacoes-v1.md", "1.5"),
			),
		).toBe(false);
	});

	it("remissão só ao documento vira ITEM -CITA-> DOCUMENTO", () => {
		const faq46 = id("faq-v1.md", "4.6");
		expect(has("CITA", faq46, "politica de documento de teste")).toBe(true);
		expect(has("CITA", faq46, "politica de perfil do investidor")).toBe(true);
		expect(has("CITA", faq46, "termo de ciencia de risco")).toBe(true);
	});

	it("DOCUMENTO -PREVALECE_SOBRE-> DOCUMENTO pelo 9.1 de cada versão do regulamento", () => {
		const prevails = graph.arestas.filter((e) => e.tipo === "PREVALECE_SOBRE");
		expect(prevails).toEqual([
			expect.objectContaining({
				de: "regulamento",
				para: "pergunta frequente",
				item: id("regulamento-v1.md", "9.1"),
			}),
			expect.objectContaining({
				de: "regulamento",
				para: "pergunta frequente",
				item: id("regulamento-v2.md", "9.1"),
			}),
		]);
	});

	it("ITEM -TRATA_DE-> CONCEITO, marcando o termo no título", () => {
		const trata = (item: string, conceito: string) =>
			graph.arestas.find(
				(e) => e.tipo === "TRATA_DE" && e.de === item && e.para === conceito,
			);
		expect(trata(id("taxas-v1.md", "2.3"), "taxa")).toMatchObject({
			titulo: true,
		});
		expect(trata(id("taxas-v1.md", "2.3"), "resgate")).toMatchObject({
			titulo: true,
		});
		expect(trata(id("kyc-v1.md", "3.1"), "origem dos recursos")).toBeDefined();
		expect(trata(id("kyc-v1.md", "3.10"), "menor de idade")).toMatchObject({
			titulo: true,
		});
		// Do lado da pergunta: "filho" leva ao item do menor representado
		expect(conceptsIn(tokens("Meu filho de 15 anos pode investir?"))).toContain(
			"menor de idade",
		);
		// Item alterado entre versões trata de mudança de versão
		expect(trata(id("regulamento-v2.md", "2.2"), "versao")).toBeDefined();
		// Conceito raro pesa mais que o comum
		const peso = (c: string) =>
			graph.conceitos.find((x) => x.id === c)?.peso ?? 0;
		expect(peso("extrato")).toBeGreaterThan(peso("resgate"));
	});

	it("nome do grafo segue o hash do corpus, como a coleção do Qdrant", () => {
		expect(graphName("abc")).toMatch(/^corpus_[0-9a-f]{12}$/);
		expect(graphName("abc")).toBe(graphName("abc"));
		expect(graphName("abc")).not.toBe(graphName("abd"));
	});
});

describe("buildGraph (cópias de teste)", () => {
	it.each([
		"corpus",
		"eval/corpus-adversarial",
		"eval/corpus-conflito",
		"eval/corpus-futuro",
	])(
		"%s: toda aresta liga nós que existem (apelido de documento ausente não vira aresta)",
		async (dir) => {
			const { graph } = await load(dir);
			const nodes = new Set([
				...graph.documentos.map((d) => d.id),
				...graph.versoes.map((v) => v.id),
				...graph.itens.map((i) => i.id),
				...graph.conceitos.map((c) => c.id),
			]);
			for (const e of graph.arestas) {
				expect(nodes.has(e.de), `${e.tipo} ${e.de}`).toBe(true);
				expect(nodes.has(e.para), `${e.tipo} ${e.para}`).toBe(true);
			}
		},
	);

	it("documento futuro: v3 substitui a v2, que substitui a v1", async () => {
		const { has } = await load("eval/corpus-futuro");
		expect(has("SUBSTITUI", "regulamento-v3.md", "regulamento-v2.md")).toBe(
			true,
		);
		expect(has("SUBSTITUI", "regulamento-v2.md", "regulamento-v1.md")).toBe(
			true,
		);
	});

	it("conflito: o comunicado não ganha prioridade sobre ninguém", async () => {
		const { graph } = await load("eval/corpus-conflito");
		const prevails = graph.arestas.filter((e) => e.tipo === "PREVALECE_SOBRE");
		expect(prevails.length).toBeGreaterThan(0);
		for (const e of prevails) {
			expect(e.de).not.toContain("comunicado");
			expect(e.para).not.toContain("comunicado");
		}
	});
});
