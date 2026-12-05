import { createHash } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import type {
	ActiveModels,
	IModelSettings,
} from "@/infra/ai/model-settings.js";
import {
	AIBusyError,
	type ChatModel,
	type Embedder,
} from "@/infra/ai/nvidia.js";
import { type Chunk, isoToInt, todayInSaoPaulo } from "@/infra/corpus/parse.js";
import type { CorpusSnapshot } from "@/infra/corpus/source.js";
import { buildGraph, citedByCount, graphName } from "@/infra/graph/build.js";
import { documentKey } from "@/infra/graph/vocabulary.js";
import type { RecalledMemory } from "@/modules/memory/schemas/index.js";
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
import {
	DEFAULT_FUSION,
	type FusionParams,
	fuseRows,
	hybridRetrieve,
} from "./graph-retrieval.js";
import { handoffKindOf } from "./handoff-kind.js";
import {
	isSuspicious,
	label,
	latestTeamDecision,
	needsHumanReview,
	renderUserMessage,
	SYSTEM_PROMPT,
} from "./prompt.js";
import { rewriteQuestion } from "./rewrite.js";
import { socialReply } from "./social.js";
import { detectStyle } from "./style.js";
import { type Checked, type MemberOutcome, vote } from "./vote.js";

export const HANDOFF =
	"Não encontrei essa regra nos documentos oficiais do cenário. Vou encaminhar sua dúvida para uma pessoa da equipe.";
/** Arquivo com texto de comando: a Lina não usa o conteúdo e encaminha (garantia no código, não só no prompt). */
export const FILE_REVIEW =
	"Um dos arquivos que você enviou terá conferência humana: vou encaminhar para a equipe.";
export const BUSY =
	"Muita gente está perguntando agora. Tente de novo em alguns instantes.";

// Os rótulos [S1] são só para o modelo; a pessoa vê as fontes em `sources`
const LABELS = /\s*[([]S\d+(?:\s*[,;e]\s*S\d+)*[)\]]/g;
export const stripLabels = (text: string) => text.replace(LABELS, "").trim();

/** Só estes fatos viram consulta: são os que casam com regra (perfil → adequação, aporte → limite). Tom, idioma e situação não. */
const SEARCH_FACTS: Record<string, string> = {
	perfil_investidor: "perfil de investidor",
	aporte_pretendido: "aporte",
	objetivo: "objetivo do investimento",
	prazo: "prazo",
};
/** Padrão de MEMORY_SEARCH_MAX: trechos a mais, no máximo, vindos da consulta da memória. */
export const MEMORY_SEARCH_MAX = 2;
/** Peso da consulta da memória no RRF (a pergunta pesa 1): menor, para ela só somar no fim. */
const MEMORY_WEIGHT = 0.5;

/** Consulta curta só com os fatos de busca ("perfil de investidor conservador; aporte US$ 20 mil"); null sem nenhum. */
export const memorySearchQuery = (memories: RecalledMemory[]) => {
	const parts = memories
		.filter((m) => Object.hasOwn(SEARCH_FACTS, m.key))
		.map((m) => `${SEARCH_FACTS[m.key]} ${m.text}`);
	return parts.length ? parts.join("; ").slice(0, 300) : null;
};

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
	const { acao, citacoes, motivo } = parsed.data;
	const answer = stripLabels(parsed.data.resposta);

	const byLabel = new Map(hits.map((hit, i) => [label(i), hit]));
	const cited = [...new Set(citacoes)];
	if (cited.some((c) => !byLabel.has(c)))
		return { rejected: "unknown_citation" };
	const sources = cited.map((c) => toSource(byLabel.get(c) as Hit));

	if (acao === "abster_e_encaminhar")
		return {
			checked: {
				action: acao,
				answer,
				sources,
				reason: "model_abstained",
				...(motivo && { motivo }),
			},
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
	/** Configuração do painel (tempo de execução). Sem ela (eval, testes): `chat`, `ensemble` e o grafo do construtor. */
	private settings: IModelSettings | null;
	/** Documentos do grafo em uso (para achar os nomes citados na pergunta); vazio = grafo fora. */
	private graphDocuments: string[] = [];
	/** Grau de cada item do grafo em uso (amortecimento de nó muito citado). */
	private citedBy = new Map<string, number>();
	private fusion: FusionParams;
	private memorySearchMax: number;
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
		modelSettings = null,
		graphFusion = DEFAULT_FUSION,
		memorySearchMax = MEMORY_SEARCH_MAX,
		topK,
		collectionBase,
		logger,
	}: {
		embedder: Embedder | null;
		chat: ChatModel | null;
		ensemble?: ChatModel[] | null;
		chunksRepository: IChunksRepository;
		graphRepository?: IGraphRepository | null;
		modelSettings?: IModelSettings | null;
		/** Calibração da fusão vetor + grafo (envs GRAPH_*). */
		graphFusion?: FusionParams;
		/** Trechos a mais pela consulta dos fatos da memória (env MEMORY_SEARCH_MAX); 0 desliga. */
		memorySearchMax?: number;
		topK: number;
		collectionBase: string;
		logger: FastifyBaseLogger;
	}) {
		this.embedder = embedder;
		this.fusion = graphFusion;
		this.memorySearchMax = memorySearchMax;
		this.chat = chat;
		this.ensemble = ensemble;
		this.repo = chunksRepository;
		this.graph = graphRepository;
		this.settings = modelSettings;
		this.topK = topK;
		this.base = collectionBase;
		this.log = logger;
	}

	/** Modelos que um pedido que começa agora usaria. */
	activeModels(): ActiveModels {
		return (
			this.settings?.current() ?? {
				chat: this.chat,
				ensemble: this.ensemble,
				graphRag: true,
			}
		);
	}

	/** No ensemble, o nome dos membros: muda a chave do cache e aparece no registro. */
	get model() {
		return modeName(this.activeModels());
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
			// Sempre construído (determinístico e barato): o grau sai daqui, igual para memória e AGE
			const built = buildGraph(chunks);
			if (!(await graph.isReady(name))) await graph.save(name, built);
			graph.use(name);
			this.graphDocuments = [
				...new Set(chunks.map((c) => documentKey(c.title))),
			];
			this.citedBy = citedByCount(built);
			await graph.prune(name);
		} catch (error) {
			this.graphDocuments = [];
			this.log.error({ err: error }, "assistant: graph build failed");
		}
	}

	/** Busca híbrida (`hybridRetrieve`): o que vai ao modelo. */
	private async retrieve(
		question: string,
		vector: number[],
		date: number,
		graphRag: boolean,
	) {
		return (await this.traceRetrieval(question, vector, date, graphRag)).fused;
	}

	/**
	 * Cada etapa da busca, com o estado em uso (grafo ligado pelo painel, documentos, top-k):
	 * `POST /retrieval/trace`. `graphRag` padrão: a configuração ativa agora.
	 */
	traceRetrieval(
		question: string,
		vector: number[],
		date: number,
		graphRag = this.activeModels().graphRag,
	) {
		return hybridRetrieve(
			{
				repo: this.repo,
				graph: graphRag ? this.graph : null,
				documents: this.graphDocuments,
				citedBy: this.citedBy,
				fusion: this.fusion,
				topK: this.topK,
				log: this.log,
			},
			question,
			vector,
			date,
		);
	}

	/**
	 * Fatos de perfil, aporte, objetivo e prazo viram uma consulta extra (mesmo filtro de vigência,
	 * sem grafo), fundida por RRF com peso menor: os trechos da pergunta ficam todos e a memória
	 * soma no máximo `memorySearchMax` trechos novos. Sem esses fatos, `hits` volta igual.
	 */
	private async memoryHits(
		memories: RecalledMemory[],
		hits: Hit[],
		date: number,
	) {
		const query = memorySearchQuery(memories);
		const max = this.memorySearchMax;
		if (!query || max === 0 || !this.embedder) return { hits, added: 0 };
		// Como o recall, nunca lança: falha aqui fica só com os trechos da pergunta
		try {
			return await this.fuseMemory(query, hits, date, max, this.embedder);
		} catch (error) {
			this.log.warn(
				{ err: (error as Error).message },
				"memória: falha na consulta extra",
			);
			return { hits, added: 0 };
		}
	}

	private async fuseMemory(
		query: string,
		hits: Hit[],
		date: number,
		max: number,
		embedder: Embedder,
	) {
		const [vector] = await embedder.embed([query], "query");
		// Só o que a pergunta não trouxe: trecho repetido somaria no RRF e reordenaria os da pergunta
		const seen = new Set(hits.map((h) => h.chunk.id));
		const found = (
			await this.repo.search(vector, date, max + hits.length)
		).filter((h) => !seen.has(h.chunk.id));
		const { rows } = fuseRows(hits, found, hits.length + max, {
			graphWeight: MEMORY_WEIGHT,
			maxInserts: max,
		});
		// Volta o Hit original: o `via` do fuseRows é do grafo e não vale aqui
		const byId = new Map(
			[...found, ...hits].map((h) => [h.chunk.id, h] as const),
		);
		return {
			hits: rows.map((r) => byId.get(r.hit.chunk.id) as Hit),
			added: rows.filter((r) => r.inserted).length,
		};
	}

	/**
	 * `onStep` (opcional) recebe as etapas enquanto acontecem (reescrita, trechos recuperados),
	 * nunca texto do modelo. Sem ele, o resultado é o mesmo.
	 */
	async ask(
		{
			question,
			referenceDate = todayInSaoPaulo(),
			history = [],
			quoted,
			files = [],
			memory,
			models = this.activeModels(),
		}: AskInput,
		onStep?: OnStep,
	): Promise<AskResult> {
		const chat = models.chat;
		const graphRag = models.graphRag && this.graph !== null;
		// Configuração que respondeu: vai no log, na gravação e na resposta
		const config = {
			ensemble: Boolean(models.ensemble && chat),
			graphRag,
			model: modeName(models),
		};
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
			config,
			handoffKind: handoffKindOf("abster_e_encaminhar", files),
		});

		// Conversa social ("oi", "obrigado"): texto pronto, sem modelo, sem fonte e sem encaminhamento.
		// Testa o que a pessoa escreveu (nunca a reescrita); com qualquer pergunta junto, segue o fluxo normal.
		// Com arquivo suspeito na conversa, nem "oi" escapa do encaminhamento
		// Tom pelo jeito de a pessoa escrever nesta conversa (o que ela escreveu, nunca a reescrita)
		const style = detectStyle([...history.map((t) => t.question), question]);
		// Arquivo que vai para conferência humana: nem "oi" escapa do encaminhamento
		const review = needsHumanReview(files);
		const social = review ? null : socialReply(question, style);
		if (social)
			return {
				action: "conversar",
				answer: social,
				sources: [],
				reason: "conversa",
				referenceDate,
				standaloneQuestion: null,
				config: { ensemble: false, graphRag: false, model: null },
			};

		if (!this.embedder || !chat) return abstain("ai_disabled");

		// Continuação: histórico e mensagem citada só servem para completar a pergunta; o prompt de resposta só vê a decisão da equipe (regra 13)
		if (history.length > 0 || quoted)
			standaloneQuestion = await rewriteQuestion(
				this.chat ?? chat,
				question,
				history,
				{
					logger: this.log,
					quoted,
				},
			);
		if (standaloneQuestion)
			emit({
				event: "rewrite",
				data: { rewrittenQuestion: standaloneQuestion },
			});
		const asked = standaloneQuestion ?? question;

		// shortcut: enquanto o arquivo suspeito existir, toda resposta encaminha (um encaminhamento por pergunta); limitar a um exigiria consultar a fila
		// Também vale para adulteração e para o mesmo documento ilegível de novo (needsHumanReview)
		const reviewed = (c: Checked): Checked =>
			review && c.action !== "abster_e_encaminhar"
				? {
						...c,
						action: "abster_e_encaminhar",
						answer: /confer[êe]ncia humana/i.test(c.answer)
							? c.answer
							: `${c.answer} ${FILE_REVIEW}`,
						reason: files.some(isSuspicious)
							? "suspicious_file"
							: "file_review",
					}
				: c;
		const done = (c: Checked, consensus?: Consensus): AskResult => {
			const { motivo, ...checked } = reviewed(c);
			return {
				...checked,
				...(consensus && { consensus }),
				referenceDate,
				standaloneQuestion,
				config,
				handoffKind: handoffKindOf(checked.action, files, motivo),
			};
		};
		const busy = () => {
			this.log.warn("assistant: AI quota exhausted");
			return { ...abstain("ai_busy"), answer: BUSY };
		};

		let hits: Hit[];
		let reply: unknown;
		let outcomes: MemberOutcome[] | null = null;
		try {
			const [vector] = await this.embedder.embed([asked], "query");
			hits = await this.retrieve(
				asked,
				vector,
				isoToInt(referenceDate),
				graphRag,
			);
			if (hits.length === 0) return abstain("no_retrieval");
			// Memória da pessoa (só com consentimento): mesmo vetor, nunca lança
			const memories = memory ? await memory.recall(vector) : [];
			if (memory) {
				const fromMemory = await this.memoryHits(
					memories,
					hits,
					isoToInt(referenceDate),
				);
				hits = fromMemory.hits;
				const similar = memories.filter((m) => m.score > 0);
				// Só contagens e score, nunca o texto dos fatos
				this.log.info(
					{
						event: "memory_recall",
						memories: memories.length,
						similar: similar.length,
						top: similar[0]?.score,
						memoryHits: fromMemory.added,
					},
					"memory",
				);
			}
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
			const message = renderUserMessage(
				asked,
				referenceDate,
				hits,
				question,
				files,
				memories,
				style,
				// Decisão da equipe vem do contexto da própria conversa (mesmo dono); não vai para a memória
				latestTeamDecision(history),
			);
			if (config.ensemble && models.ensemble) {
				const members = models.ensemble;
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
			} else reply = await chat.completeJson(SYSTEM_PROMPT, message);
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

/** Nome do modo: o modelo único ou `ensemble:<membros>`. Separa o cache e aparece no registro. */
export const modeName = (m: ActiveModels) =>
	m.ensemble && m.chat
		? `ensemble:${m.ensemble.map((c) => c.model).join("+")}`
		: (m.chat?.model ?? null);
