// Avaliação só de recuperação (EVAL_RETRIEVAL_ONLY=1): o mesmo gabarito, sem modelo de chat
// (só reescrita de continuação, opcional). Gasta só embeddings, uma vez: cada pergunta é
// embedada uma vez e medida em todas as configurações, do só vetor às calibrações do grafo.
import type { Embedder } from "@/infra/ai/nvidia.js";
import { type Chunk, isoToInt } from "@/infra/corpus/parse.js";
import { buildGraph, citedByCount } from "@/infra/graph/build.js";
import { documentKey } from "@/infra/graph/vocabulary.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import {
	type FusionParams,
	hybridRetrieve,
} from "@/modules/questions/services/graph-retrieval.js";
import { silentLog } from "@/testing/fakes.js";
import { withoutDocuments } from "./bases.js";
import { CATEGORIES, type Category, categoryOf } from "./summary.js";

export type RetrievalCase = {
	id: string;
	pergunta: string;
	data_referencia: string;
	acao: string;
	fonte: string | null;
	item: string | null;
	holdout?: boolean;
	base?: string;
	sem_documentos?: string[];
	historico?: unknown[];
	exige_reescrita?: boolean;
};

/** `fusion` null = só a busca vetorial (GRAPH_RAG=off). */
export type RetrievalConfig = { name: string; fusion: FusionParams | null };

const label = (f: FusionParams) =>
	`amort ${f.hubDamping} · limite ${f.maxInserts ?? "∞"} · peso ${f.graphWeight}`;

/**
 * Só vetor, a calibração das envs e uma grade pequena. Com top-k 4, limite 2 = sem limite (a
 * fusão intercala, no máximo 2 do grafo entram) e peso < ~0,95 = nenhuma inserção (o 1º do grafo
 * não passa o 4º do vetor): o peso 0,9 cobre o regime "o grafo só reordena".
 */
export const retrievalConfigs = (current: FusionParams): RetrievalConfig[] => {
	const grid: FusionParams[] = [];
	for (const graphWeight of [1, 0.9])
		for (const maxInserts of graphWeight === 1 ? [null, 1, 0] : [null])
			for (const hubDamping of [0, 0.5, 1, 2])
				grid.push({ graphWeight, maxInserts, hubDamping });
	return [
		{ name: "só vetor", fusion: null },
		{ name: `envs (${label(current)})`, fusion: current },
		...grid.map((fusion) => ({ name: label(fusion), fusion })),
	];
};

/** Cada texto embedado uma vez: as bases repetem quase todos os trechos. */
export const memoEmbedder = (inner: Embedder): Embedder => {
	const cache = new Map<string, number[]>();
	return {
		model: inner.model,
		async embed(texts, kind) {
			const key = (t: string) => `${kind}\u0000${t}`;
			const missing = [...new Set(texts.filter((t) => !cache.has(key(t))))];
			if (missing.length) {
				const vectors = await inner.embed(missing, kind);
				missing.forEach((t, i) => {
					cache.set(key(t), vectors[i]);
				});
			}
			return texts.map((t) => cache.get(key(t)) as number[]);
		},
	};
};

type Base = {
	repo: MemoryChunksRepository;
	graph: MemoryGraphRepository;
	documents: string[];
	citedBy: Map<string, number>;
};

/** Mesma indexação do QuestionsService (vetor + grafo em memória), sem o service. */
async function indexBase(embedder: Embedder, chunks: Chunk[]): Promise<Base> {
	const repo = new MemoryChunksRepository();
	await repo.create("eval");
	await repo.upsert(
		"eval",
		chunks,
		await embedder.embed(
			chunks.map((c) => c.text),
			"passage",
		),
	);
	repo.use("eval");
	const built = buildGraph(chunks);
	const graph = new MemoryGraphRepository();
	await graph.save("eval", built);
	graph.use("eval");
	return {
		repo,
		graph,
		documents: [...new Set(chunks.map((c) => documentKey(c.title)))],
		citedBy: citedByCount(built),
	};
}

export type Measure = {
	/** null: pergunta sem item esperado (não entra na recuperação nem no MRR). */
	found: boolean | null;
	/** Posição do item esperado no top-k (1 = S1). */
	rank: number | null;
	/** "arquivo#item" que só o grafo trouxe e entraram no top-k. */
	inserted: string[];
};

export type MeasuredCase = {
	id: string;
	holdout: boolean;
	category: Category;
	expected: string | null;
	/** A pergunta usada (a reescrita, numa continuação reescrita). */
	question: string;
	/** Na ordem de `configs`. */
	measures: Measure[];
};

export async function measureRetrieval({
	embedder,
	cases,
	corpora,
	configs,
	topK,
	rewrite,
}: {
	embedder: Embedder;
	cases: RetrievalCase[];
	corpora: Record<string, { chunks: Chunk[] }>;
	configs: RetrievalConfig[];
	topK: number;
	/** Reescrita da continuação (EVAL_MODEL); sem ela, os casos `exige_reescrita` ficam fora. */
	rewrite?: (q: RetrievalCase) => Promise<string | null>;
}): Promise<{
	rows: MeasuredCase[];
	skipped: { id: string; reason: string }[];
}> {
	const skipped: { id: string; reason: string }[] = [];
	const asked: { q: RetrievalCase; question: string }[] = [];
	for (const q of cases) {
		const rewritten = q.historico && rewrite ? await rewrite(q) : null;
		if (q.exige_reescrita && !rewritten)
			skipped.push({
				id: q.id,
				reason: rewrite
					? "reescrita falhou"
					: "continuação que exige reescrita (defina EVAL_MODEL)",
			});
		else asked.push({ q, question: rewritten ?? q.pergunta });
	}

	const bases = new Map<string, Promise<Base>>();
	const baseOf = (q: RetrievalCase) => {
		const name = q.base ?? "oficial";
		const key = [name, ...(q.sem_documentos ?? [])].join("|");
		if (!bases.has(key))
			bases.set(
				key,
				indexBase(
					embedder,
					withoutDocuments(corpora[name], q.sem_documentos).chunks,
				),
			);
		return bases.get(key) as Promise<Base>;
	};
	// Indexa uma base por vez (uma chamada de embedding cada) e embeda todas as perguntas numa só
	for (const { q } of asked) await baseOf(q);
	const vectors = await embedder.embed(
		asked.map((a) => a.question),
		"query",
	);

	const rows: MeasuredCase[] = [];
	for (const [i, { q, question }] of asked.entries()) {
		const base = await baseOf(q);
		const expected = q.fonte && q.item ? `${q.fonte}#${q.item}` : null;
		const measures: Measure[] = [];
		for (const { fusion } of configs) {
			const t = await hybridRetrieve(
				{
					repo: base.repo,
					graph: fusion ? base.graph : null,
					documents: fusion ? base.documents : [],
					citedBy: base.citedBy,
					fusion: fusion ?? undefined,
					topK,
					log: silentLog,
				},
				question,
				vectors[i],
				isoToInt(q.data_referencia),
			);
			const names = t.rows.map(
				(r) => `${r.hit.chunk.document}#${r.hit.chunk.item}`,
			);
			const at = expected ? names.indexOf(expected) : -1;
			measures.push({
				found: expected ? at >= 0 : null,
				rank: at >= 0 ? at + 1 : null,
				inserted: t.rows.flatMap((r, j) => (r.inserted ? [names[j]] : [])),
			});
		}
		rows.push({
			id: q.id,
			holdout: q.holdout === true,
			category: categoryOf(q),
			expected,
			question,
			measures,
		});
	}
	return { rows, skipped };
}

export type ConfigScore = {
	found: number;
	total: number;
	mrr: number;
	inserts: number;
	/** Inserções do grafo que não são o item esperado (ou em pergunta sem item esperado). */
	useless: number;
};

export const scoreOf = (rows: MeasuredCase[], c: number): ConfigScore => {
	const measured = rows.filter((r) => r.expected);
	const m = (r: MeasuredCase) => r.measures[c];
	return {
		found: measured.filter((r) => m(r).found).length,
		total: measured.length,
		mrr: measured.length
			? measured.reduce(
					(s, r) => s + (m(r).rank ? 1 / (m(r).rank as number) : 0),
					0,
				) / measured.length
			: 0,
		inserts: rows.reduce((s, r) => s + m(r).inserted.length, 0),
		useless: rows.reduce(
			(s, r) => s + m(r).inserted.filter((n) => n !== r.expected).length,
			0,
		),
	};
};

/**
 * Regra de escolha, fixada antes dos números: maior recuperação no desenvolvimento; empate →
 * maior MRR; empate → menos inserções inúteis; empate → a que vem antes na lista (menos intrusiva).
 * O holdout nunca entra na escolha.
 */
export const pickConfig = (dev: MeasuredCase[], configs: RetrievalConfig[]) =>
	configs
		.map((config, i) => ({ config, i, s: scoreOf(dev, i) }))
		.toSorted(
			(a, b) =>
				b.s.found - a.s.found ||
				b.s.mrr - a.s.mrr ||
				a.s.useless - b.s.useless ||
				a.i - b.i,
		)[0];

const pct = (s: ConfigScore) => `${s.found}/${s.total}`;
const mrr = (s: ConfigScore) => s.mrr.toFixed(3);

/** Relatório em markdown: só vetor × envs lado a lado, por conjunto e categoria; depois a grade. */
export function retrievalReport(
	rows: MeasuredCase[],
	configs: RetrievalConfig[],
	skipped: { id: string; reason: string }[],
): string[] {
	const sets = [
		["desenvolvimento", rows.filter((r) => !r.holdout)],
		["holdout", rows.filter((r) => r.holdout)],
	] as const;
	const [off, on] = [0, 1];
	const dev = sets[0][1];
	const best = pickConfig(dev, configs);
	const via = new Map<string, number>();
	for (const r of rows)
		for (const n of r.measures[on].inserted) via.set(n, (via.get(n) ?? 0) + 1);
	const changed = rows.filter(
		(r) => r.measures[off].rank !== r.measures[on].rank,
	);
	return [
		"# Recuperação: só vetor × vetor+grafo",
		"",
		`Mesmas perguntas, embeddings e top-k; só a busca muda. Coluna "grafo" = ${configs[on].name}.`,
		"",
		"| Conjunto | Categoria | Recuperação só vetor | Recuperação grafo | MRR só vetor | MRR grafo | Inserções do grafo (inúteis) |",
		"|---|---|---|---|---|---|---|",
		...sets.flatMap(([name, list]) =>
			[...CATEGORIES, "total" as const].map((cat) => {
				const sub =
					cat === "total" ? list : list.filter((r) => r.category === cat);
				const [a, b] = [scoreOf(sub, off), scoreOf(sub, on)];
				return `| ${name} | ${cat} | ${pct(a)} | ${pct(b)} | ${mrr(a)} | ${mrr(b)} | ${b.inserts} (${b.useless}) |`;
			}),
		),
		"",
		"## Onde o grafo mudou a posição do item esperado",
		"",
		"| id | conjunto | esperado | posição só vetor | posição grafo |",
		"|---|---|---|---|---|",
		...changed.map(
			(r) =>
				`| ${r.id} | ${r.holdout ? "holdout" : "dev"} | ${r.expected} | ${r.measures[off].rank ?? "fora"} | ${r.measures[on].rank ?? "fora"} |`,
		),
		"",
		`## Itens que entraram via grafo (${configs[on].name})`,
		"",
		"| item | vezes |",
		"|---|---|",
		...[...via]
			.toSorted((a, b) => b[1] - a[1])
			.map(([n, k]) => `| ${n} | ${k} |`),
		"",
		"## Grade de calibração (só desenvolvimento)",
		"",
		"| configuração | recuperação | MRR | inserções | inúteis |",
		"|---|---|---|---|---|",
		...configs.map((c, i) => {
			const s = scoreOf(dev, i);
			return `| ${c.name}${i === best.i ? " ← escolhida" : ""} | ${pct(s)} | ${mrr(s)} | ${s.inserts} | ${s.useless} |`;
		}),
		"",
		"Regra: maior recuperação no desenvolvimento; empate → maior MRR → menos inserções inúteis → a primeira da lista.",
		`Holdout da escolhida (só reportado, não usado na escolha): recuperação ${pct(scoreOf(sets[1][1], best.i))}, MRR ${mrr(scoreOf(sets[1][1], best.i))}.`,
		"",
		`Puladas: ${skipped.map((s) => `${s.id} (${s.reason})`).join(", ") || "nenhuma"}.`,
		`Sem item esperado (contam só nas inserções): ${
			rows
				.filter((r) => !r.expected)
				.map((r) => r.id)
				.join(", ") || "nenhuma"
		}.`,
	];
}
