import type { FastifyBaseLogger } from "fastify";
import type { ItemNode } from "@/infra/graph/build.js";
import {
	extractMentions,
	isEmpty,
	type Mentions,
} from "@/infra/graph/extract.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";
import type { IGraphRepository } from "@/modules/questions/interfaces/graph.repository.interface.js";

export const MAX_HOPS = 3;
/** Cada salto vale metade do item de onde saiu. */
const DECAY = 0.5;
/** Fica fora do ranking o item com menos que esta fração do melhor: ruído não toma vaga do vetor. */
const MIN_SHARE = 0.25;

const isValid = (i: ItemNode, date: number) =>
	i.validFrom <= date && i.validTo >= date;

/**
 * Menções da pergunta → ids de itens vigentes na data, do mais ao menos ligado.
 * Pontos: conceitos em comum (peso do conceito, em dobro no título do item), documento citado
 * na pergunta, item citado pelo número, prioridade declarada entre os documentos citados e
 * versão que começou numa data citada. Depois até 3 saltos: CITA leva metade dos pontos para o
 * item citado (um item citado por vários itens da pergunta sobe), e ALTERA leva os pontos de um
 * item fora de vigência para a versão que o altera (v1 → v2 → v3).
 */
export async function graphRank(
	graph: IGraphRepository,
	mentions: Mentions,
	date: number,
	k: number,
): Promise<{ id: string; score: number }[]> {
	if (isEmpty(mentions)) return [];
	const nodes = new Map<string, ItemNode>();
	const score = new Map<string, number>();
	const add = (item: ItemNode, points: number) => {
		nodes.set(item.id, item);
		score.set(item.id, (score.get(item.id) ?? 0) + points);
	};
	const best = () => Math.max(1, ...score.values());

	for (const r of await graph.conceptItems(mentions.concepts))
		add(r.item, r.peso * (r.titulo ? 2 : 1));
	for (const [id, s] of score)
		if (mentions.documents.includes(nodes.get(id)?.documento ?? ""))
			score.set(id, s * 1.5);

	// Sinais explícitos valem o dobro do melhor item por conceito
	const strong = [
		...(mentions.items.length
			? (await graph.itemsByNumber(mentions.items.map((i) => i.numero))).filter(
					(item) =>
						mentions.items.some(
							(m) =>
								m.numero === item.numero &&
								(!m.documento || m.documento === item.documento),
						),
				)
			: []),
		...(mentions.dates.length ? await graph.changedItems(mentions.dates) : []),
		...(mentions.documents.length >= 2
			? await graph.prevailing(mentions.documents)
			: []),
	];
	const bonus = 2 * best();
	for (const item of strong) add(item, bonus);

	let frontier = new Map(score);
	const seen = new Set(score.keys());
	for (let hop = 1; hop <= MAX_HOPS && frontier.size > 0; hop++) {
		const next = new Map<string, number>();
		for (const { de, tipo, item } of await graph.neighbors([
			...frontier.keys(),
		])) {
			const from = nodes.get(de) as ItemNode;
			const points =
				tipo === "CITA"
					? DECAY * (frontier.get(de) ?? 0)
					: // ALTERA só leva da versão fora de vigência para a outra
						isValid(from, date)
						? 0
						: (frontier.get(de) ?? 0);
			if (points <= 0) continue;
			add(item, points);
			if (!seen.has(item.id))
				next.set(item.id, (next.get(item.id) ?? 0) + points);
		}
		for (const id of next.keys()) seen.add(id);
		frontier = next;
	}

	const ranked = [...score]
		.filter(([id]) => isValid(nodes.get(id) as ItemNode, date))
		.map(([id, s]) => ({ id, score: s }))
		.toSorted((a, b) => b.score - a.score);
	const top = ranked[0]?.score ?? 0;
	return ranked.filter((r) => r.score >= MIN_SHARE * top).slice(0, k);
}

/** Constante usual do Reciprocal Rank Fusion. */
const RRF_K = 60;

/**
 * Funde a busca vetorial com a busca restrita aos itens do grafo (os dois já vêm do banco
 * vetorial, com o filtro de vigência) por Reciprocal Rank Fusion: soma 1/(60 + posição) em cada
 * lista. No empate, o vetor vem antes. `via`: "grafo" quando o vetor sozinho não trouxe o trecho.
 */
export function fuse(vector: Hit[], graph: Hit[], k: number): Hit[] {
	const fused = new Map<string, { hit: Hit; score: number }>();
	const add = (list: Hit[], via: Hit["via"]) =>
		list.forEach((hit, rank) => {
			const prev = fused.get(hit.chunk.id);
			fused.set(hit.chunk.id, {
				hit: prev?.hit ?? { ...hit, via },
				score: (prev?.score ?? 0) + 1 / (RRF_K + rank + 1),
			});
		});
	add(vector, "vetor");
	add(graph, "grafo");
	return [...fused.values()]
		.toSorted((a, b) => b.score - a.score)
		.slice(0, k)
		.map((f) => f.hit);
}

export type RetrievalTrace = {
	mentions: Mentions;
	/** Busca vetorial pura (top-k, vigentes na data). */
	vector: Hit[];
	/** Ranking do grafo (ids e pontos); vazio sem menção, com o grafo fora ou em falha. */
	ranked: { id: string; score: number }[];
	/** Os trechos do ranking do grafo, vindos do banco vetorial, na ordem do grafo. */
	linked: Hit[];
	/** O que vai ao modelo. */
	fused: Hit[];
	/** false: GRAPH_RAG=off, grafo não construído ou consulta falhou (ficou só o vetor). */
	graphUsed: boolean;
};

/**
 * Busca híbrida: a busca vetorial de sempre e, com o grafo, uma segunda busca no banco vetorial
 * restrita aos itens ligados às menções da pergunta, fundidas por RRF no mesmo top-k. Os trechos
 * sempre vêm do banco vetorial (com o filtro de vigência); do grafo só saem ids. Sem menção
 * reconhecida, ou com o grafo fora, o resultado é o da busca vetorial. Devolve cada etapa: o
 * QuestionsService usa só `fused`; `POST /retrieval/trace` mostra todas.
 */
export async function hybridRetrieve(
	{
		repo,
		graph,
		documents,
		topK,
		log,
	}: {
		repo: IChunksRepository;
		graph: IGraphRepository | null;
		/** Documentos do grafo em uso; vazio = grafo fora. */
		documents: string[];
		topK: number;
		log: FastifyBaseLogger;
	},
	question: string,
	vector: number[],
	date: number,
): Promise<RetrievalTrace> {
	const hits = await repo.search(vector, date, topK);
	const mentions = extractMentions(question, documents);
	const vectorOnly = {
		mentions,
		vector: hits,
		ranked: [],
		linked: [],
		fused: hits,
	};
	if (!graph || documents.length === 0)
		return { ...vectorOnly, graphUsed: false };
	try {
		const ranked = await graphRank(graph, mentions, date, topK);
		if (ranked.length === 0) return { ...vectorOnly, graphUsed: true };
		const found = new Map(
			(
				await repo.search(
					vector,
					date,
					ranked.length,
					ranked.map((r) => r.id),
				)
			).map((h) => [h.chunk.id, h]),
		);
		// Na ordem do grafo, não do cosseno
		const linked = ranked.flatMap((r) => found.get(r.id) ?? []);
		return {
			mentions,
			vector: hits,
			ranked,
			linked,
			fused: fuse(hits, linked, topK),
			graphUsed: true,
		};
	} catch (error) {
		log.warn({ err: error }, "assistant: graph query failed");
		return { ...vectorOnly, graphUsed: false };
	}
}
