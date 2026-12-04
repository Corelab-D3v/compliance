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

/** Constante usual do Reciprocal Rank Fusion. */
export const RRF_K = 60;

/** Calibração da fusão (envs GRAPH_RRF_WEIGHT, GRAPH_MAX_INSERTS, GRAPH_HUB_DAMPING). */
export type FusionParams = {
	/** Peso da lista do grafo no RRF; o vetor pesa 1. */
	graphWeight: number;
	/** Máximo de trechos que só o grafo trouxe no top-k final; null = sem limite. */
	maxInserts: number | null;
	/** Pontos do grafo ÷ (1 + hubDamping·ln(1 + grau)), grau = itens que citam este; 0 = desligado. */
	hubDamping: number;
};

/**
 * Medido no `npm run eval` só de recuperação (2026-12-04, Nemotron embed, top-k 4, desenvolvimento):
 * só vetor 27/30; grafo sem limite 29/30 com 16 inserções inúteis; limite 1, 29/30 com 14.
 * Amortecer pelo grau e baixar o peso só pioraram (o 7.2 é muitas vezes o item certo).
 */
export const DEFAULT_FUSION: FusionParams = {
	graphWeight: 1,
	maxInserts: 1,
	hubDamping: 0,
};

/** Envs GRAPH_* → parâmetros; env ausente fica no padrão. */
export const fusionFromEnv = (e: {
	GRAPH_RRF_WEIGHT?: number;
	GRAPH_MAX_INSERTS?: number;
	GRAPH_HUB_DAMPING?: number;
}): FusionParams => ({
	graphWeight: e.GRAPH_RRF_WEIGHT ?? DEFAULT_FUSION.graphWeight,
	maxInserts: e.GRAPH_MAX_INSERTS ?? DEFAULT_FUSION.maxInserts,
	hubDamping: e.GRAPH_HUB_DAMPING ?? DEFAULT_FUSION.hubDamping,
});

/** O que deu pontos ao item: `de` = conceito, documento, número do item, data ou item de origem do salto. */
export type GraphReason = {
	tipo:
		| "TRATA_DE"
		| "DOCUMENTO"
		| "ITEM"
		| "DATA"
		| "PREVALECE_SOBRE"
		| "CITA"
		| "ALTERA";
	de: string;
	pontos: number;
};

export type GraphRanked = {
	id: string;
	/** Pontos já amortecidos. */
	score: number;
	/** Itens que citam este (CITA de entrada). */
	degree: number;
	/** Fator aplicado aos pontos (1 = nenhum). */
	damping: number;
	reasons: GraphReason[];
};

/**
 * Por que um item sugerido pelo grafo não foi ao modelo: fora de vigência na data, abaixo de 25%
 * do melhor, além do top-k do grafo, sem trecho no banco vetorial, cortado pelo limite de
 * inserções ou pela fusão (outros somaram mais no RRF).
 */
export type GraphDropReason =
	| "vigencia"
	| "minimo"
	| "top_k"
	| "sem_trecho"
	| "limite_de_insercoes"
	| "fusao";

export type GraphDropped = GraphRanked & { reason: GraphDropReason };

/**
 * Menções da pergunta → ids de itens vigentes na data, do mais ao menos ligado.
 * Pontos: conceitos em comum (peso do conceito, em dobro no título do item), documento citado
 * na pergunta, item citado pelo número, prioridade declarada entre os documentos citados e
 * versão que começou numa data citada. Depois até 3 saltos: CITA leva metade dos pontos para o
 * item citado (um item citado por vários itens da pergunta sobe), e ALTERA leva os pontos de um
 * item fora de vigência para a versão que o altera (v1 → v2 → v3). Por fim, os pontos de item
 * muito citado são amortecidos pelo grau (`hubDamping`), menos os dos sinais explícitos.
 * `dropped`: o que pontuou e ficou de fora, com o motivo.
 */
export async function graphRank(
	graph: IGraphRepository,
	mentions: Mentions,
	date: number,
	k: number,
	{
		citedBy = new Map<string, number>(),
		hubDamping = DEFAULT_FUSION.hubDamping,
	}: { citedBy?: Map<string, number>; hubDamping?: number } = {},
): Promise<{ ranked: GraphRanked[]; dropped: GraphDropped[] }> {
	if (isEmpty(mentions)) return { ranked: [], dropped: [] };
	const nodes = new Map<string, ItemNode>();
	const score = new Map<string, number>();
	const reasons = new Map<string, Map<string, GraphReason>>();
	const add = (
		item: ItemNode,
		points: number,
		why: Omit<GraphReason, "pontos">,
	) => {
		nodes.set(item.id, item);
		score.set(item.id, (score.get(item.id) ?? 0) + points);
		const mine = reasons.get(item.id) ?? new Map<string, GraphReason>();
		const key = `${why.tipo}:${why.de}`;
		mine.set(key, { ...why, pontos: (mine.get(key)?.pontos ?? 0) + points });
		reasons.set(item.id, mine);
	};
	const best = () => Math.max(1, ...score.values());

	for (const r of await graph.conceptItems(mentions.concepts))
		add(r.item, r.peso * (r.titulo ? 2 : 1), {
			tipo: "TRATA_DE",
			de: r.conceito,
		});
	for (const [id, s] of score) {
		const item = nodes.get(id) as ItemNode;
		if (mentions.documents.includes(item.documento))
			add(item, s * 0.5, { tipo: "DOCUMENTO", de: item.documento });
	}

	// Sinais explícitos valem o dobro do melhor item por conceito
	const strong: (readonly [ItemNode, Omit<GraphReason, "pontos">])[] = [
		...(mentions.items.length
			? (await graph.itemsByNumber(mentions.items.map((i) => i.numero)))
					.filter((item) =>
						mentions.items.some(
							(m) =>
								m.numero === item.numero &&
								(!m.documento || m.documento === item.documento),
						),
					)
					.map((i) => [i, { tipo: "ITEM", de: i.numero }] as const)
			: []),
		...(mentions.dates.length
			? (await graph.changedItems(mentions.dates)).map(
					(i) => [i, { tipo: "DATA", de: String(i.validFrom) }] as const,
				)
			: []),
		...(mentions.documents.length >= 2
			? (await graph.prevailing(mentions.documents)).map(
					(i) => [i, { tipo: "PREVALECE_SOBRE", de: i.documento }] as const,
				)
			: []),
	];
	const bonus = 2 * best();
	for (const [item, why] of strong) add(item, bonus, why);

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
			add(item, points, { tipo, de });
			if (!seen.has(item.id))
				next.set(item.id, (next.get(item.id) ?? 0) + points);
		}
		for (const id of next.keys()) seen.add(id);
		frontier = next;
	}

	// Sinal explícito (item pelo número, data, prioridade) não amortece: a pergunta pediu aquele item
	const explicit = new Set(strong.map(([i]) => i.id));
	const scored = [...score]
		.map(([id, s]): GraphRanked => {
			const degree = citedBy.get(id) ?? 0;
			const damping = explicit.has(id)
				? 1
				: 1 / (1 + hubDamping * Math.log(1 + degree));
			return {
				id,
				score: s * damping,
				degree,
				damping,
				reasons: [...(reasons.get(id)?.values() ?? [])],
			};
		})
		.toSorted((a, b) => b.score - a.score);
	const valid = scored.filter((r) =>
		isValid(nodes.get(r.id) as ItemNode, date),
	);
	const top = valid[0]?.score ?? 0;
	const ranked: GraphRanked[] = [];
	const dropped: GraphDropped[] = scored
		.filter((r) => !isValid(nodes.get(r.id) as ItemNode, date))
		.map((r) => ({ ...r, reason: "vigencia" }));
	for (const r of valid)
		if (r.score < MIN_SHARE * top) dropped.push({ ...r, reason: "minimo" });
		else if (ranked.length >= k) dropped.push({ ...r, reason: "top_k" });
		else ranked.push(r);
	return { ranked, dropped };
}

/** Um trecho da fusão: posição (1 = primeiro) e contribuição RRF de cada lista. */
export type FusedRow = {
	hit: Hit;
	vector: { rank: number; rrf: number } | null;
	graph: { rank: number; rrf: number } | null;
	/** Soma RRF. */
	score: number;
	origin: "vetor" | "grafo" | "ambos";
	/** Só o grafo trouxe e ocupou uma das vagas do limite de inserções. */
	inserted: boolean;
};

/**
 * Funde a busca vetorial com a busca restrita aos itens do grafo (os dois já vêm do banco
 * vetorial, com o filtro de vigência) por Reciprocal Rank Fusion: soma peso/(60 + posição) em
 * cada lista (o vetor pesa 1). No empate, o vetor vem antes. Trecho que só o grafo trouxe entra
 * no top-k até `maxInserts`; a vaga passa ao próximo da fusão. `via`: "grafo" quando o vetor
 * sozinho não trouxe o trecho. `cut`: o que ficou fora do top-k, com o motivo.
 */
export function fuseRows(
	vector: Hit[],
	graph: Hit[],
	k: number,
	{
		graphWeight,
		maxInserts,
	}: Pick<FusionParams, "graphWeight" | "maxInserts"> = DEFAULT_FUSION,
): {
	rows: FusedRow[];
	cut: (FusedRow & { reason: "limite_de_insercoes" | "fusao" })[];
} {
	const all = new Map<string, FusedRow>();
	vector.forEach((hit, i) => {
		const rrf = 1 / (RRF_K + i + 1);
		all.set(hit.chunk.id, {
			hit: { ...hit, via: "vetor" },
			vector: { rank: i + 1, rrf },
			graph: null,
			score: rrf,
			origin: "vetor",
			inserted: false,
		});
	});
	graph.forEach((hit, i) => {
		const rrf = graphWeight / (RRF_K + i + 1);
		const prev = all.get(hit.chunk.id);
		if (prev)
			Object.assign(prev, {
				graph: { rank: i + 1, rrf },
				score: prev.score + rrf,
				origin: "ambos",
			});
		else
			all.set(hit.chunk.id, {
				hit: { ...hit, via: "grafo" },
				vector: null,
				graph: { rank: i + 1, rrf },
				score: rrf,
				origin: "grafo",
				inserted: false,
			});
	});
	const rows: FusedRow[] = [];
	const cut: (FusedRow & { reason: "limite_de_insercoes" | "fusao" })[] = [];
	let inserts = 0;
	for (const row of [...all.values()].toSorted((a, b) => b.score - a.score))
		if (row.origin === "grafo" && maxInserts !== null && inserts >= maxInserts)
			cut.push({ ...row, reason: "limite_de_insercoes" });
		else if (rows.length >= k) cut.push({ ...row, reason: "fusao" });
		else {
			if (row.origin === "grafo") {
				row.inserted = true;
				inserts++;
			}
			rows.push(row);
		}
	return { rows, cut };
}

/** Só os trechos da fusão (ver `fuseRows`). */
export const fuse = (
	vector: Hit[],
	graph: Hit[],
	k: number,
	params?: Pick<FusionParams, "graphWeight" | "maxInserts">,
) => fuseRows(vector, graph, k, params).rows.map((r) => r.hit);

export type RetrievalTrace = {
	mentions: Mentions;
	/** Busca vetorial pura (top-k, vigentes na data). */
	vector: Hit[];
	/** Ranking do grafo (ids, pontos, grau, amortecimento e motivos); vazio sem menção, com o grafo fora ou em falha. */
	ranked: GraphRanked[];
	/** O que o grafo pontuou e não foi ao modelo, com o motivo. */
	graphDropped: GraphDropped[];
	/** Os trechos do ranking do grafo, vindos do banco vetorial, na ordem do grafo. */
	linked: Hit[];
	/** O que vai ao modelo. */
	fused: Hit[];
	/** `fused` com a posição e a contribuição RRF de cada lista. */
	rows: FusedRow[];
	/** Parâmetros da fusão em uso. */
	fusion: FusionParams;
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
		citedBy = new Map(),
		fusion = DEFAULT_FUSION,
		topK,
		log,
	}: {
		repo: IChunksRepository;
		graph: IGraphRepository | null;
		/** Documentos do grafo em uso; vazio = grafo fora. */
		documents: string[];
		/** Grau de cada item (`citedByCount`), para o amortecimento. */
		citedBy?: Map<string, number>;
		fusion?: FusionParams;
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
		graphDropped: [],
		linked: [],
		fused: hits,
		rows: fuseRows(hits, [], topK).rows,
		fusion,
	};
	if (!graph || documents.length === 0)
		return { ...vectorOnly, graphUsed: false };
	try {
		const { ranked, dropped } = await graphRank(graph, mentions, date, topK, {
			citedBy,
			hubDamping: fusion.hubDamping,
		});
		if (ranked.length === 0)
			return { ...vectorOnly, graphDropped: dropped, graphUsed: true };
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
		const { rows, cut } = fuseRows(hits, linked, topK, fusion);
		const byId = new Map(ranked.map((r) => [r.id, r]));
		return {
			mentions,
			vector: hits,
			ranked,
			graphDropped: [
				...dropped,
				...ranked.flatMap((r): GraphDropped[] =>
					found.has(r.id) ? [] : [{ ...r, reason: "sem_trecho" }],
				),
				...cut.flatMap((c): GraphDropped[] => {
					const r = c.graph && byId.get(c.hit.chunk.id);
					return r ? [{ ...r, reason: c.reason }] : [];
				}),
			],
			linked,
			fused: rows.map((r) => r.hit),
			rows,
			fusion,
			graphUsed: true,
		};
	} catch (error) {
		log.warn({ err: error }, "assistant: graph query failed");
		return { ...vectorOnly, graphUsed: false };
	}
}
