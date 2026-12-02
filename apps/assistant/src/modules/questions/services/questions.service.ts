import { createHash } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import {
	AIBusyError,
	type ChatModel,
	type Embedder,
} from "@/infra/ai/nvidia.js";
import { type Chunk, isoToInt, todayInSaoPaulo } from "@/infra/corpus/parse.js";
import type { CorpusSnapshot } from "@/infra/corpus/source.js";
import { buildGraph, graphName } from "@/infra/graph/build.js";
import { extractMentions } from "@/infra/graph/extract.js";
import { documentKey } from "@/infra/graph/vocabulary.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";
import type { IGraphRepository } from "@/modules/questions/interfaces/graph.repository.interface.js";
import type {
	AskInput,
	AskResult,
	IQuestionsService,
} from "@/modules/questions/interfaces/questions.service.interface.js";
import {
	type Consensus,
	ModelReplySchema,
	type OnStep,
	type StepEvent,
} from "@/modules/questions/schemas/index.js";
import { fuse, graphRank } from "./graph-retrieval.js";
import { label, renderUserMessage, SYSTEM_PROMPT } from "./prompt.js";
import { rewriteQuestion } from "./rewrite.js";
import { type Checked, type MemberOutcome, vote } from "./vote.js";

export const HANDOFF =
	"Não encontrei essa regra nos documentos oficiais do cenário. Vou encaminhar sua dúvida para uma pessoa da equipe.";
export const BUSY =
	"Muita gente está perguntando agora. Tente de novo em alguns instantes.";

// Os rótulos [S1] são só para o modelo; a pessoa vê as fontes em `sources`
const LABELS = /\s*[([]S\d+(?:\s*[,;e]\s*S\d+)*[)\]]/g;
export const stripLabels = (text: string) => text.replace(LABELS, "").trim();

const toSource = ({ chunk }: Hit) => ({
	document: chunk.document,
	version: chunk.version,
	item: chunk.item,
	excerpt: chunk.excerpt,
});

/**
 * As garantias sobre a resposta de um modelo: formato, citação obrigatória e só de trecho recuperado.
 * Mesma função no modo de um modelo só e para cada membro do ensemble.
 */
export function checkReply(
	reply: unknown,
	hits: Hit[],
): { checked: Checked } | { rejected: string } {
	const parsed = ModelReplySchema.safeParse(reply);
	if (!parsed.success) return { rejected: "invalid_model_reply" };
	const { acao, citacoes } = parsed.data;
	const answer = stripLabels(parsed.data.resposta);

	const byLabel = new Map(hits.map((hit, i) => [label(i), hit]));
	const cited = [...new Set(citacoes)];
	if (cited.some((c) => !byLabel.has(c)))
		return { rejected: "unknown_citation" };
	const sources = cited.map((c) => toSource(byLabel.get(c) as Hit));

	if (acao === "abster_e_encaminhar")
		return {
			checked: { action: acao, answer, sources, reason: "model_abstained" },
		};
	if (sources.length === 0) return { rejected: "answer_without_citation" };
	return { checked: { action: acao, answer, sources, reason: "answered" } };
}

/**
 * Pergunta → trechos vigentes na data → modelo → resposta citada.
 * As garantias ficam aqui, não no prompt: sem citação válida, ou com citação de um trecho
 * que não foi recuperado, a resposta vira "vou chamar alguém". Falha de IA também, menos cota
 * esgotada (429), que volta como `ai_busy` com o texto de "tente de novo".
 * Com ENSEMBLE=on, os mesmos trechos vão em paralelo a cada membro; cada resposta passa pelas
 * garantias e a votação (`vote.ts`, determinística) escolhe. Sem maioria, encaminha.
 */
export class QuestionsService implements IQuestionsService {
	private embedder: Embedder | null;
	private chat: ChatModel | null;
	/** null: ENSEMBLE=off, só `chat` responde. `chat` segue fazendo a reescrita nos dois modos. */
	private ensemble: ChatModel[] | null;
	private repo: IChunksRepository;
	private topK: number;
	private base: string;
	private log: FastifyBaseLogger;
	/** null: GRAPH_RAG=off, só a busca vetorial. */
	private graph: IGraphRepository | null;
	/** Documentos do grafo em uso (para achar os nomes citados na pergunta); vazio = grafo fora. */
	private graphDocuments: string[] = [];
	private ingested = false;
	private active: string | null = null;
	// Reindexações em fila: a última chamada define o corpus final
	private queue: Promise<unknown> = Promise.resolve();
	private waiting: ReturnType<IQuestionsService["reindexFrom"]> | null = null;

	constructor({
		embedder,
		chat,
		ensemble = null,
		chunksRepository,
		graphRepository = null,
		topK,
		collectionBase,
		logger,
	}: {
		embedder: Embedder | null;
		chat: ChatModel | null;
		ensemble?: ChatModel[] | null;
		chunksRepository: IChunksRepository;
		graphRepository?: IGraphRepository | null;
		topK: number;
		collectionBase: string;
		logger: FastifyBaseLogger;
	}) {
		this.embedder = embedder;
		this.chat = chat;
		this.ensemble = ensemble;
		this.repo = chunksRepository;
		this.graph = graphRepository;
		this.topK = topK;
		this.base = collectionBase;
		this.log = logger;
	}

	/** No ensemble, o nome dos membros: muda a chave do cache e aparece no registro. */
	get model() {
		if (this.ensemble && this.chat)
			return `ensemble:${this.ensemble.map((m) => m.model).join("+")}`;
		return this.chat?.model ?? null;
	}

	isIngested() {
		return this.ingested;
	}

	/** Coleção em uso nas buscas (hash do corpus + modelo de embedding); null antes de indexar. */
	get collection() {
		return this.active;
	}

	/**
	 * Indexa o corpus numa coleção própria (hash do corpus + modelo de embedding) e só depois troca
	 * a coleção das buscas: perguntas durante a indexação seguem respondidas pelo corpus anterior.
	 */
	reindex(corpus: { chunks: Chunk[]; hash: string }) {
		const run = this.queue.then(() => this.doReindex(corpus));
		this.queue = run.catch(() => {});
		return run;
	}

	/**
	 * Busca o corpus dentro da fila, logo antes de indexar: uma busca lenta e antiga não termina
	 * depois de uma nova. Chamadas que chegam enquanto outra ainda espera na fila viram uma só
	 * (a fonte devolve o estado atual, então a busca da que espera já pega a mudança).
	 */
	reindexFrom(source: () => Promise<CorpusSnapshot>) {
		if (this.waiting) return this.waiting;
		const run = this.queue.then(async () => {
			this.waiting = null;
			const corpus = await source();
			return { ...(await this.doReindex(corpus)), origin: corpus.origin };
		});
		this.waiting = run;
		this.queue = run.catch(() => {});
		return run;
	}

	private async doReindex({ chunks, hash }: { chunks: Chunk[]; hash: string }) {
		const embedder = this.embedder;
		if (!embedder) throw new Error("NVIDIA_API_KEY ausente: sem embeddings");
		const version = createHash("sha256")
			.update(hash)
			.update(embedder.model)
			.digest("hex")
			.slice(0, 12);
		const collection = `${this.base}_${version}`;
		const created = !(await this.repo.isReady(collection));
		if (created) {
			const vectors = await embedder.embed(
				chunks.map((c) => c.text),
				"passage",
			);
			await this.repo.create(collection, vectors[0].length);
			await this.repo.upsert(collection, chunks, vectors);
		}
		this.repo.use(collection);
		this.active = collection;
		await this.repo.prune(collection);
		this.ingested = true;
		await this.reindexGraph(chunks, hash);
		return { created, chunks: chunks.length, collection };
	}

	/**
	 * Grafo do mesmo corpus, versionado pelo hash dele. Falha aqui não impede a indexação:
	 * as perguntas seguem só com a busca vetorial até a próxima reindexação.
	 */
	private async reindexGraph(chunks: Chunk[], hash: string) {
		const graph = this.graph;
		if (!graph) return;
		try {
			const name = graphName(hash);
			if (!(await graph.isReady(name)))
				await graph.save(name, buildGraph(chunks));
			graph.use(name);
			this.graphDocuments = [
				...new Set(chunks.map((c) => documentKey(c.title))),
			];
			await graph.prune(name);
		} catch (error) {
			this.graphDocuments = [];
			this.log.error({ err: error }, "assistant: graph build failed");
		}
	}

	/**
	 * Busca híbrida: a busca vetorial de sempre e, com o grafo, uma segunda busca no banco vetorial
	 * restrita aos itens ligados às menções da pergunta, fundidas por RRF no mesmo top-k. Os trechos
	 * sempre vêm do banco vetorial (com o filtro de vigência); do grafo só saem ids. Sem menção
	 * reconhecida, ou com o grafo fora, o resultado é o da busca vetorial.
	 */
	private async retrieve(question: string, vector: number[], date: number) {
		const hits = await this.repo.search(vector, date, this.topK);
		if (!this.graph || this.graphDocuments.length === 0) return hits;
		try {
			const ranked = await graphRank(
				this.graph,
				extractMentions(question, this.graphDocuments),
				date,
				this.topK,
			);
			if (ranked.length === 0) return hits;
			const found = new Map(
				(
					await this.repo.search(
						vector,
						date,
						ranked.length,
						ranked.map((r) => r.id),
					)
				).map((h) => [h.chunk.id, h]),
			);
			// Na ordem do grafo, não do cosseno
			const linked = ranked.flatMap((r) => found.get(r.id) ?? []);
			return fuse(hits, linked, this.topK);
		} catch (error) {
			this.log.warn({ err: error }, "assistant: graph query failed");
			return hits;
		}
	}

	/**
	 * `onStep` (opcional) recebe as etapas enquanto acontecem (reescrita, trechos recuperados),
	 * nunca texto do modelo. Sem ele, o resultado é o mesmo.
	 */
	async ask(
		{ question, referenceDate = todayInSaoPaulo(), history = [] }: AskInput,
		onStep?: OnStep,
	): Promise<AskResult> {
		// Quem ouve (a conexão SSE) não pode mudar a resposta: erro no callback é ignorado
		const emit = (step: StepEvent) => {
			try {
				onStep?.(step);
			} catch {}
		};
		let standaloneQuestion: string | null = null;
		const abstain = (reason: string): AskResult => ({
			action: "abster_e_encaminhar",
			answer: HANDOFF,
			sources: [],
			reason,
			referenceDate,
			standaloneQuestion,
		});

		if (!this.embedder || !this.chat) return abstain("ai_disabled");

		// Continuação: o histórico só serve para completar a pergunta; o prompt de resposta nunca o vê
		if (history.length > 0)
			standaloneQuestion = await rewriteQuestion(this.chat, question, history, {
				logger: this.log,
			});
		if (standaloneQuestion)
			emit({
				event: "rewrite",
				data: { rewrittenQuestion: standaloneQuestion },
			});
		const asked = standaloneQuestion ?? question;

		const done = (c: Checked, consensus?: Consensus): AskResult => ({
			...c,
			...(consensus && { consensus }),
			referenceDate,
			standaloneQuestion,
		});
		const busy = () => {
			this.log.warn("assistant: AI quota exhausted");
			return { ...abstain("ai_busy"), answer: BUSY };
		};

		let hits: Hit[];
		let reply: unknown;
		let outcomes: MemberOutcome[] | null = null;
		try {
			const [vector] = await this.embedder.embed([asked], "query");
			hits = await this.retrieve(asked, vector, isoToInt(referenceDate));
			if (hits.length === 0) return abstain("no_retrieval");
			emit({
				event: "retrieval",
				data: {
					hits: hits.map((hit, i) => ({
						label: label(i),
						...toSource(hit),
						score: hit.score,
						...(hit.via && { via: hit.via }),
					})),
				},
			});
			const message = renderUserMessage(asked, referenceDate, hits, question);
			if (this.ensemble) {
				const members = this.ensemble;
				// Mesmos trechos para todos; allSettled: membro que falha só não vota
				const settled = await Promise.allSettled(
					members.map((m) => m.completeJson(SYSTEM_PROMPT, message)),
				);
				outcomes = settled.map((s, i) => ({
					model: members[i].model,
					...(s.status === "fulfilled"
						? checkReply(s.value, hits)
						: { failed: s.reason }),
				}));
			} else reply = await this.chat.completeJson(SYSTEM_PROMPT, message);
		} catch (error) {
			// Cota esgotada não é dúvida sem regra: o controller avisa "tente de novo" e não abre encaminhamento
			if (error instanceof AIBusyError) return busy();
			this.log.error({ err: error }, "assistant: AI or vector store failed");
			return abstain("ai_error");
		}

		if (outcomes) {
			for (const o of outcomes)
				if ("failed" in o && !(o.failed instanceof AIBusyError))
					this.log.error(
						{ err: o.failed, model: o.model },
						"assistant: ensemble member failed",
					);
			// Nenhum membro respondeu (429 ou erro): como a cota esgotada, "tente de novo" sem encaminhar
			if (outcomes.every((o) => "failed" in o)) return busy();
			const { winner, consensus } = vote(outcomes);
			return winner
				? done(winner, consensus)
				: { ...abstain("ensemble_disagreement"), consensus };
		}

		const result = checkReply(reply, hits);
		return "rejected" in result
			? abstain(result.rejected)
			: done(result.checked);
	}
}
