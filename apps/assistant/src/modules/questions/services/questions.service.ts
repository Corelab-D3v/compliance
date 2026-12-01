import { createHash } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import {
	AIBusyError,
	type ChatModel,
	type Embedder,
} from "@/infra/ai/nvidia.js";
import { type Chunk, isoToInt, todayInSaoPaulo } from "@/infra/corpus/parse.js";
import type { CorpusSnapshot } from "@/infra/corpus/source.js";
import type {
	Hit,
	IChunksRepository,
} from "@/modules/questions/interfaces/chunks.repository.interface.js";
import type {
	AskInput,
	AskResult,
	IQuestionsService,
} from "@/modules/questions/interfaces/questions.service.interface.js";
import {
	ModelReplySchema,
	type OnStep,
	type StepEvent,
} from "@/modules/questions/schemas/index.js";
import { label, renderUserMessage, SYSTEM_PROMPT } from "./prompt.js";
import { rewriteQuestion } from "./rewrite.js";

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
 * Pergunta → trechos vigentes na data → modelo → resposta citada.
 * As garantias ficam aqui, não no prompt: sem citação válida, ou com citação de um trecho
 * que não foi recuperado, a resposta vira "vou chamar alguém". Falha de IA também, menos cota
 * esgotada (429), que volta como `ai_busy` com o texto de "tente de novo".
 */
export class QuestionsService implements IQuestionsService {
	private embedder: Embedder | null;
	private chat: ChatModel | null;
	private repo: IChunksRepository;
	private topK: number;
	private base: string;
	private log: FastifyBaseLogger;
	private ingested = false;
	private active: string | null = null;
	// Reindexações em fila: a última chamada define o corpus final
	private queue: Promise<unknown> = Promise.resolve();
	private waiting: ReturnType<IQuestionsService["reindexFrom"]> | null = null;

	constructor({
		embedder,
		chat,
		chunksRepository,
		topK,
		collectionBase,
		logger,
	}: {
		embedder: Embedder | null;
		chat: ChatModel | null;
		chunksRepository: IChunksRepository;
		topK: number;
		collectionBase: string;
		logger: FastifyBaseLogger;
	}) {
		this.embedder = embedder;
		this.chat = chat;
		this.repo = chunksRepository;
		this.topK = topK;
		this.base = collectionBase;
		this.log = logger;
	}

	get model() {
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
		return { created, chunks: chunks.length, collection };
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

		let hits: Hit[];
		let reply: unknown;
		try {
			const [vector] = await this.embedder.embed([asked], "query");
			hits = await this.repo.search(vector, isoToInt(referenceDate), this.topK);
			if (hits.length === 0) return abstain("no_retrieval");
			emit({
				event: "retrieval",
				data: {
					hits: hits.map((hit, i) => ({
						label: label(i),
						...toSource(hit),
						score: hit.score,
					})),
				},
			});
			reply = await this.chat.completeJson(
				SYSTEM_PROMPT,
				renderUserMessage(asked, referenceDate, hits, question),
			);
		} catch (error) {
			// Cota esgotada não é dúvida sem regra: o controller avisa "tente de novo" e não abre encaminhamento
			if (error instanceof AIBusyError) {
				this.log.warn("assistant: NVIDIA quota exhausted");
				return { ...abstain("ai_busy"), answer: BUSY };
			}
			this.log.error({ err: error }, "assistant: AI or vector store failed");
			return abstain("ai_error");
		}

		const parsed = ModelReplySchema.safeParse(reply);
		if (!parsed.success) return abstain("invalid_model_reply");
		const { acao, citacoes } = parsed.data;
		const answer = stripLabels(parsed.data.resposta);

		const byLabel = new Map(hits.map((hit, i) => [label(i), hit]));
		const cited = [...new Set(citacoes)];
		if (cited.some((c) => !byLabel.has(c))) return abstain("unknown_citation");
		const sources = cited.map((c) => toSource(byLabel.get(c) as Hit));

		if (acao === "abster_e_encaminhar")
			return {
				action: acao,
				answer,
				sources,
				reason: "model_abstained",
				referenceDate,
				standaloneQuestion,
			};
		if (sources.length === 0) return abstain("answer_without_citation");
		return {
			action: acao,
			answer,
			sources,
			reason: "answered",
			referenceDate,
			standaloneQuestion,
		};
	}
}
