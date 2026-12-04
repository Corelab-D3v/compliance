import { createHash } from "node:crypto";
import type { Chunk } from "@/infra/corpus/parse.js";
import {
	conceptsIn,
	documentKey,
	documentNames,
	findPhrase,
	namesIn,
	tokens,
} from "./vocabulary.js";

/** Item do grafo: o mesmo id do trecho no banco vetorial. */
export type ItemNode = {
	id: string;
	/** Chave do documento (título normalizado): v1 e v2 do regulamento são o mesmo documento. */
	documento: string;
	/** Arquivo da versão ("regulamento-v2.md"). */
	arquivo: string;
	numero: string;
	validFrom: number;
	validTo: number;
};

export type Edge =
	| { tipo: "TEM"; de: string; para: string }
	| { tipo: "CONTEM"; de: string; para: string }
	| { tipo: "SUBSTITUI"; de: string; para: string }
	| { tipo: "ALTERA"; de: string; para: string }
	/** Remissão: para um item, ou para o documento quando o texto não diz o item. */
	| { tipo: "CITA"; de: string; para: string }
	/** `item`: o item que declara a prioridade (vale só enquanto ele estiver vigente). */
	| { tipo: "PREVALECE_SOBRE"; de: string; para: string; item: string }
	/** `titulo`: o termo está no título do item, não só no corpo. */
	| { tipo: "TRATA_DE"; de: string; para: string; titulo: boolean };

export type Graph = {
	documentos: { id: string; titulo: string }[];
	versoes: {
		id: string;
		documento: string;
		versao: string;
		validFrom: number;
		validTo: number;
	}[];
	itens: ItemNode[];
	/** `peso`: raridade do conceito no corpus (IDF), para "resgate" não afogar "segunda via". */
	conceitos: { id: string; peso: number }[];
	arestas: Edge[];
};

/** Sobe quando a construção muda: o grafo é versionado por este número e pelo hash do corpus. */
export const GRAPH_VERSION = "g1";

/**
 * Grau de cada item: quantos itens o citam (CITA de entrada). O 7.2 do regulamento é citado por 7
 * e acumula pontos dos saltos em quase toda pergunta: a busca híbrida amortece pelo grau.
 * Sai do mesmo `buildGraph`, então vale igual para o grafo em memória e o do AGE.
 */
export const citedByCount = (graph: Graph) => {
	const count = new Map<string, number>();
	for (const e of graph.arestas)
		if (e.tipo === "CITA") count.set(e.para, (count.get(e.para) ?? 0) + 1);
	return count;
};

export const graphName = (corpusHash: string) =>
	`corpus_${createHash("sha256")
		.update(GRAPH_VERSION)
		.update(corpusHash)
		.digest("hex")
		.slice(0, 12)}`;

/**
 * Corpus já parseado → grafo. Sem LLM: versões pela vigência, ALTERA pela diferença de texto
 * entre versões, CITA pelas remissões ("item 7.2 do regulamento"), PREVALECE_SOBRE pela regra
 * de prioridade escrita ("o regulamento vigente prevalece sobre a FAQ") e TRATA_DE pela lista
 * de conceitos. A vigência vem dos trechos (a da API, quando o corpus vem de lá).
 */
export function buildGraph(chunks: Chunk[]): Graph {
	const itens: ItemNode[] = chunks.map((c) => ({
		id: c.id,
		documento: documentKey(c.title),
		arquivo: c.document,
		numero: c.item,
		validFrom: c.validFrom,
		validTo: c.validTo,
	}));
	const byId = new Map(itens.map((i) => [i.id, i]));
	const arestas: Edge[] = [];

	const documentos = [
		...new Map(chunks.map((c) => [documentKey(c.title), c.title] as const)),
	].map(([id, titulo]) => ({ id, titulo }));
	const versoes = [
		...new Map(
			chunks.map((c) => [
				c.document,
				{
					id: c.document,
					documento: documentKey(c.title),
					versao: c.version,
					validFrom: c.validFrom,
					validTo: c.validTo,
				},
			]),
		).values(),
	];
	for (const v of versoes)
		arestas.push({ tipo: "TEM", de: v.documento, para: v.id });
	for (const i of itens)
		arestas.push({ tipo: "CONTEM", de: i.arquivo, para: i.id });

	// Versões de cada documento em ordem de vigência: cada uma substitui a anterior
	const altered = new Set<string>();
	for (const d of documentos) {
		const ordered = versoes
			.filter((v) => v.documento === d.id)
			.toSorted((a, b) => a.validFrom - b.validFrom);
		for (let k = 1; k < ordered.length; k++) {
			const [older, newer] = [ordered[k - 1], ordered[k]];
			arestas.push({ tipo: "SUBSTITUI", de: newer.id, para: older.id });
			const previous = new Map(
				chunks.filter((c) => c.document === older.id).map((c) => [c.item, c]),
			);
			for (const c of chunks.filter((c) => c.document === newer.id)) {
				const old = previous.get(c.item);
				if (old && old.excerpt !== c.excerpt) {
					arestas.push({ tipo: "ALTERA", de: c.id, para: old.id });
					altered.add(c.id);
				}
			}
		}
	}

	const names = documentNames(documentos.map((d) => d.id));
	const itemsOf = (documento: string, numero: string) =>
		itens.filter((i) => i.documento === documento && i.numero === numero);

	const trata = new Map<string, Map<string, boolean>>();
	for (const c of chunks) {
		const self = byId.get(c.id) as ItemNode;
		const words = tokens(c.excerpt);

		// Remissões a item: "item 7.2 do regulamento", "termo de ciência de riscos, item 1.5";
		// sem documento por perto, é do próprio documento ("observado o prazo do item 7.2")
		const named = namesIn(words, names);
		const used = new Set<number>();
		words.forEach((w, i) => {
			const numero = words[i + 1];
			if (w !== "item" || !/^\d+(\.\d+)+$/.test(numero ?? "")) return;
			const after = named.find(
				(n) =>
					n.start === i + 3 && ["do", "da", "no", "na"].includes(words[i + 2]),
			);
			const before = named.find((n) => n.end === i - 1);
			const target = after ?? before;
			if (target) used.add(target.start);
			for (const t of itemsOf(target?.key ?? self.documento, numero))
				if (t.id !== self.id)
					arestas.push({ tipo: "CITA", de: self.id, para: t.id });
		});
		// Remissão só ao documento ("conforme a política de documentos de teste")
		for (const key of new Set(
			named
				.filter((n) => !used.has(n.start) && n.key !== self.documento)
				.map((n) => n.key),
		))
			arestas.push({ tipo: "CITA", de: self.id, para: key });

		// "o regulamento vigente prevalece sobre a FAQ"
		for (const at of findPhrase(words, ["prevalec*", "sobre"])) {
			const from = named.find((n) => n.end === at - 1 || n.end === at - 2);
			const to = named.find((n) => n.start === at + 2 || n.start === at + 3);
			if (from && to && from.key !== to.key)
				arestas.push({
					tipo: "PREVALECE_SOBRE",
					de: from.key,
					para: to.key,
					item: self.id,
				});
		}

		const concepts = new Map<string, boolean>();
		for (const id of conceptsIn(words)) concepts.set(id, false);
		for (const id of conceptsIn(tokens(c.heading))) concepts.set(id, true);
		if (altered.has(c.id) && !concepts.has("versao"))
			concepts.set("versao", false);
		trata.set(c.id, concepts);
	}

	const df = new Map<string, number>();
	for (const concepts of trata.values())
		for (const id of concepts.keys()) df.set(id, (df.get(id) ?? 0) + 1);
	const conceitos = [...df].map(([id, n]) => ({
		id,
		peso: Math.log(1 + itens.length / n),
	}));
	for (const [item, concepts] of trata)
		for (const [id, titulo] of concepts)
			arestas.push({ tipo: "TRATA_DE", de: item, para: id, titulo });

	return { documentos, versoes, itens, conceitos, arestas };
}
