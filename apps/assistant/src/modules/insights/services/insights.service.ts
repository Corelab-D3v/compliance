import type { FastifyBaseLogger } from "fastify";
import { NotFoundError, ServiceUnavailableError } from "@/core/errors/index.js";
import { AIBusyError, type Embedder } from "@/infra/ai/nvidia.js";
import {
	type Chunk,
	isoToInt,
	OPEN_ENDED,
	todayInSaoPaulo,
} from "@/infra/corpus/parse.js";
import { buildGraph, type Graph } from "@/infra/graph/build.js";
import type { GraphNode, TraceBody } from "@/modules/insights/schemas/index.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";
import {
	type GraphRanked,
	RRF_K,
} from "@/modules/questions/services/graph-retrieval.js";
import {
	BUSY,
	type QuestionsService,
} from "@/modules/questions/services/questions.service.js";
import { pca2d } from "./projection.js";

const toIso = (n: number) => {
	const s = String(n);
	return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}`;
};

const ref = (c: Chunk) => ({
	documento: c.document,
	versao: c.version,
	item: c.item,
	titulo: c.heading,
});

/** O que a coleção ativa permite mostrar; calculado uma vez por coleção. */
type Snapshot = {
	collection: string;
	chunks: Map<string, Chunk>;
	graph: Graph;
	points: ({ id: string; x: number; y: number } & ReturnType<typeof ref>)[];
};

/**
 * Leituras para a tela "Como a Lina busca". Nada aqui chama o modelo de chat nem grava interação.
 * O grafo é reconstruído dos trechos da coleção ativa com o mesmo `buildGraph` da indexação
 * (determinístico: é o mesmo grafo gravado no AGE) e a busca do trace é a do QuestionsService.
 */
export class InsightsService {
	private questions: QuestionsService;
	private repo: IChunksRepository;
	private embedder: Embedder | null;
	private log: FastifyBaseLogger;
	// A promessa, não o resultado: dois primeiros pedidos juntos leem a coleção uma vez só
	private cache: { collection: string; snapshot: Promise<Snapshot> } | null =
		null;

	constructor({
		uncachedQuestionsService,
		chunksRepository,
		embedder,
		logger,
	}: {
		uncachedQuestionsService: QuestionsService;
		chunksRepository: IChunksRepository;
		embedder: Embedder | null;
		logger: FastifyBaseLogger;
	}) {
		this.questions = uncachedQuestionsService;
		this.repo = chunksRepository;
		this.embedder = embedder;
		this.log = logger;
	}

	private activeCollection() {
		const collection = this.questions.collection;
		if (!collection)
			throw new ServiceUnavailableError(
				"Corpus ainda não indexado",
				"NOT_INDEXED",
			);
		return collection;
	}

	/** Coleção nova (reindexação) troca a chave e recalcula na próxima leitura. */
	private snapshot() {
		const collection = this.activeCollection();
		if (this.cache?.collection !== collection) {
			const snapshot = this.load(collection);
			this.cache = { collection, snapshot };
			snapshot.catch(() => {
				if (this.cache?.snapshot === snapshot) this.cache = null;
			});
		}
		return this.cache.snapshot;
	}

	private async load(collection: string): Promise<Snapshot> {
		const points = await this.repo.all();
		const chunks = points.map((p) => p.chunk);
		const xy = pca2d(points.map((p) => p.vector));
		return {
			collection,
			chunks: new Map(chunks.map((c) => [c.id, c])),
			graph: buildGraph(chunks),
			points: chunks.map((c, i) => ({ id: c.id, ...xy[i], ...ref(c) })),
		};
	}

	private nodes(graph: Graph, chunks: Map<string, Chunk>, date: number) {
		const valid = (v: { validFrom: number; validTo: number }) =>
			v.validFrom <= date && v.validTo >= date;
		const span = (v: { validFrom: number; validTo: number }) => ({
			validFrom: toIso(v.validFrom),
			...(v.validTo !== OPEN_ENDED && { validTo: toIso(v.validTo) }),
		});
		const titles = new Map(graph.documentos.map((d) => [d.id, d.titulo]));
		const nodes: GraphNode[] = [
			...graph.documentos.map((d) => ({
				id: d.id,
				tipo: "documento" as const,
				rotulo: d.titulo,
				vigente: graph.versoes.some((v) => v.documento === d.id && valid(v)),
			})),
			...graph.versoes.map((v) => ({
				id: v.id,
				tipo: "versao" as const,
				rotulo: `${titles.get(v.documento)} · v${v.versao}`,
				documento: v.id,
				versao: v.versao,
				vigente: valid(v),
				...span(v),
			})),
			...graph.itens.map((i) => {
				const c = chunks.get(i.id) as Chunk;
				return {
					id: i.id,
					tipo: "item" as const,
					rotulo: `${c.item} ${c.heading}`,
					documento: c.document,
					versao: c.version,
					item: c.item,
					vigente: valid(i),
					...span(i),
				};
			}),
			...graph.conceitos.map((c) => ({
				id: c.id,
				tipo: "conceito" as const,
				rotulo: c.id,
				vigente: true,
			})),
		];
		return nodes;
	}

	async graph(date = todayInSaoPaulo()) {
		const { collection, graph, chunks } = await this.snapshot();
		return {
			collection,
			date,
			nodes: this.nodes(graph, chunks, isoToInt(date)),
			edges: graph.arestas.map(({ de, para, tipo }) => ({ de, para, tipo })),
		};
	}

	async item(id: string, date = todayInSaoPaulo()) {
		const { graph, chunks } = await this.snapshot();
		const chunk = chunks.get(id);
		if (!chunk) throw new NotFoundError("Item", id);
		// shortcut: monta todos os nós para achar uns poucos; o corpus tem dezenas de itens
		const byId = new Map(
			this.nodes(graph, chunks, isoToInt(date)).map((n) => [n.id, n]),
		);
		const cites = graph.arestas.filter((e) => e.tipo === "CITA");
		const pick = (ids: string[]) =>
			[...new Set(ids)].flatMap((x) => byId.get(x) ?? []);
		return {
			...(byId.get(id) as GraphNode),
			texto: chunk.excerpt,
			cita: pick(cites.filter((e) => e.de === id).map((e) => e.para)),
			citadoPor: pick(cites.filter((e) => e.para === id).map((e) => e.de)),
		};
	}

	async vectorMap() {
		const { collection, points } = await this.snapshot();
		return { collection, points };
	}

	/** Só a recuperação da pergunta: 1 embedding, nenhum chat, nenhuma gravação. */
	async trace({ question, referenceDate = todayInSaoPaulo() }: TraceBody) {
		this.activeCollection();
		if (!this.embedder)
			throw new ServiceUnavailableError("IA desligada", "AI_UNAVAILABLE");
		let vector: number[];
		try {
			[vector] = await this.embedder.embed([question], "query");
		} catch (error) {
			this.log.warn({ err: (error as Error).message }, "trace: embed failed");
			throw error instanceof AIBusyError
				? new ServiceUnavailableError(BUSY, "AI_BUSY")
				: new ServiceUnavailableError("IA indisponível", "AI_UNAVAILABLE");
		}
		const t = await this.questions.traceRetrieval(
			question,
			vector,
			isoToInt(referenceDate),
		);
		const scored = ({ chunk, score }: Hit) => ({
			id: chunk.id,
			score,
			...ref(chunk),
		});
		const { chunks } = await this.snapshot();
		const refOf = (id: string) => {
			const c = chunks.get(id);
			return c && ref(c);
		};
		// Motivos com rótulo legível: o item de origem do salto vira "arquivo#item"
		const detail = ({ degree, damping, reasons }: GraphRanked) => ({
			degree,
			damping,
			reasons: reasons.map((r) => {
				const c = chunks.get(r.de);
				return {
					...r,
					rotulo:
						(r.tipo === "CITA" || r.tipo === "ALTERA") && c
							? `${c.document}#${c.item}`
							: r.de,
				};
			}),
		});
		const ranked = new Map(t.ranked.map((r) => [r.id, r]));
		return {
			question,
			referenceDate,
			mentions: { ...t.mentions, dates: t.mentions.dates.map(toIso) },
			graph: t.ranked.map((r) => ({
				id: r.id,
				score: r.score,
				...refOf(r.id),
				...detail(r),
			})),
			vector: t.vector.map(scored),
			fused: t.rows.map((row, i) => {
				const g = row.graph && ranked.get(row.hit.chunk.id);
				return {
					...scored(row.hit),
					via: row.hit.via ?? ("vetor" as const),
					rank: i + 1,
					origin: row.origin,
					vector: row.vector && { ...row.vector, score: row.hit.score },
					graph:
						row.graph && g
							? { ...row.graph, points: g.score, ...detail(g) }
							: null,
					rrfScore: row.score,
					insertedByGraph: row.inserted,
				};
			}),
			graphDropped: t.graphDropped.map((d) => ({
				id: d.id,
				score: d.score,
				...refOf(d.id),
				...detail(d),
				reason: d.reason,
			})),
			fusion: {
				rrfK: RRF_K,
				vectorWeight: 1,
				...t.fusion,
				graphRag: t.graphUsed,
			},
			mode: { graphRag: t.graphUsed ? ("on" as const) : ("off" as const) },
		};
	}
}
