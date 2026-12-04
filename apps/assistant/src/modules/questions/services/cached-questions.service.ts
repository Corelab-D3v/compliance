import { todayInSaoPaulo } from "@/infra/corpus/parse.js";
import type {
	AskInput,
	AskResult,
	IQuestionsService,
} from "@/modules/questions/interfaces/questions.service.interface.js";
import type { OnStep, StepEvent } from "@/modules/questions/schemas/index.js";
import { PROMPT_VERSION } from "./prompt.js";
import { modeName } from "./questions.service.js";

const MAX_ENTRIES = 500;
const TTL_MS = 6 * 60 * 60 * 1000;

// Só respostas e abstenções legítimas (sem evidência). Falha de IA, cota ou citação rejeitada não.
const CACHEABLE = new Set(["answered", "model_abstained", "no_retrieval"]);

/** LRU em memória com validade: o assistente é um processo só. */
export class TtlLru<V> {
	private map = new Map<string, { value: V; expires: number }>();
	constructor(
		private max = MAX_ENTRIES,
		private ttlMs = TTL_MS,
		private now = Date.now,
	) {}

	get(key: string) {
		const entry = this.map.get(key);
		if (!entry) return undefined;
		this.map.delete(key);
		if (entry.expires <= this.now()) return undefined;
		this.map.set(key, entry);
		return entry.value;
	}

	set(key: string, value: V) {
		this.map.delete(key);
		this.map.set(key, { value, expires: this.now() + this.ttlMs });
		if (this.map.size > this.max) {
			const oldest = this.map.keys().next().value;
			if (oldest !== undefined) this.map.delete(oldest);
		}
	}
}

export const normalizeQuestion = (question: string) =>
	question
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ")
		.replace(/[\s?!.…]+$/u, "");

/**
 * Reindexação (outra coleção), troca de prompt, de modelo/ensemble ou do grafo mudam a chave:
 * o cache antigo some sozinho e um modo nunca serve a resposta de outro.
 */
export const cacheKey = (k: {
	question: string;
	referenceDate: string;
	collection: string;
	promptVersion: string;
	model: string | null;
	graphRag: boolean;
}) =>
	JSON.stringify([
		normalizeQuestion(k.question),
		k.referenceDate,
		k.collection,
		k.promptVersion,
		k.model,
		k.graphRag,
	]);

type Entry = { result: AskResult; retrieval?: StepEvent };

/**
 * Decorator do QuestionsService: guarda o resultado FINAL, já validado pelas garantias do service,
 * de perguntas sem histórico. Gravação e limite por visitante ficam no controller e na rota,
 * então continuam valendo a cada pedido. O `npm run eval` usa o service direto, sem cache.
 */
export class CachedQuestionsService implements IQuestionsService {
	private inner: IQuestionsService;
	constructor(
		{
			uncachedQuestionsService,
		}: { uncachedQuestionsService: IQuestionsService },
		private cache = new TtlLru<Entry>(),
	) {
		this.inner = uncachedQuestionsService;
	}

	get model() {
		return this.inner.model;
	}

	get collection() {
		return this.inner.collection;
	}

	activeModels() {
		return this.inner.activeModels();
	}

	isIngested() {
		return this.inner.isIngested();
	}

	reindex(corpus: Parameters<IQuestionsService["reindex"]>[0]) {
		return this.inner.reindex(corpus);
	}

	reindexFrom(source: Parameters<IQuestionsService["reindexFrom"]>[0]) {
		return this.inner.reindexFrom(source);
	}

	async ask(input: AskInput, onStep?: OnStep): Promise<AskResult> {
		const collection = this.inner.collection;
		// Continuação (histórico ou mensagem citada) e arquivos dependem da conversa; sem coleção ativa não há o que versionar.
		// Memória é de uma pessoa só: a resposta pode citá-la, então nunca lê nem grava no cache
		if (
			input.history?.length ||
			input.quoted ||
			input.files?.length ||
			input.memory ||
			!collection
		)
			return this.inner.ask(input, onStep);

		// A data padrão é decidida aqui e repassada: chave e resposta usam a mesma
		const referenceDate = input.referenceDate ?? todayInSaoPaulo();
		// Retrato dos modelos: a chave e a resposta usam o mesmo, mesmo se o painel trocar no meio
		const models = input.models ?? this.inner.activeModels();
		const key = cacheKey({
			question: input.question,
			referenceDate,
			collection,
			promptVersion: PROMPT_VERSION,
			model: modeName(models),
			graphRag: models.graphRag,
		});

		const hit = this.cache.get(key);
		if (hit) {
			// Mesmos eventos de um acerto lento; quem ouve não pode mudar a resposta
			if (hit.retrieval)
				try {
					onStep?.(hit.retrieval);
				} catch {}
			return { ...hit.result, cached: true };
		}

		let retrieval: StepEvent | undefined;
		const result = await this.inner.ask(
			{ ...input, referenceDate, models },
			(step) => {
				if (step.event === "retrieval") retrieval = step;
				onStep?.(step);
			},
		);
		if (CACHEABLE.has(result.reason) && result.standaloneQuestion === null)
			this.cache.set(key, { result, retrieval });
		return result;
	}
}
