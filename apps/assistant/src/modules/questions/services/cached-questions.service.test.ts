import { describe, expect, it, vi } from "vitest";
import type {
	AskInput,
	AskResult,
	IQuestionsService,
} from "@/modules/questions/interfaces/questions.service.interface.js";
import type { OnStep, StepEvent } from "@/modules/questions/schemas/index.js";
import {
	CachedQuestionsService,
	cacheKey,
	normalizeQuestion,
	TtlLru,
} from "./cached-questions.service.js";
import { PROMPT_VERSION } from "./prompt.js";

const RETRIEVAL: StepEvent = {
	event: "retrieval",
	data: {
		hits: [
			{
				label: "S1",
				document: "regulamento",
				version: "2.0",
				item: "4.1",
				excerpt: "Taxa de US$ 10.",
				score: 0.9,
			},
		],
	},
};

const result = (reason: string, over: Partial<AskResult> = {}): AskResult => ({
	action: reason === "answered" ? "responder" : "abster_e_encaminhar",
	answer: "A taxa é de US$ 10.",
	sources: [],
	reason,
	referenceDate: "2026-10-28",
	standaloneQuestion: null,
	...over,
});

/** Service interno falso: conta as chamadas e emite o retrieval como o real. */
function inner(reason = "answered", over: Partial<AskResult> = {}) {
	const fake = {
		model: "chat-a" as string | null,
		collection: "corpus_aaa" as string | null,
		isIngested: () => true,
		reindex: vi.fn(),
		reindexFrom: vi.fn(),
		ask: vi.fn(async (input: AskInput, onStep?: OnStep) => {
			onStep?.(RETRIEVAL);
			return result(reason, { referenceDate: input.referenceDate, ...over });
		}),
	};
	return fake;
}

const cached = (fake: ReturnType<typeof inner>, cache?: TtlLru<never>) =>
	new CachedQuestionsService(
		{ uncachedQuestionsService: fake as unknown as IQuestionsService },
		cache,
	);

const ASK = { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" };

describe("chave do cache", () => {
	it("normaliza espaços, caixa e pontuação final", () => {
		expect(normalizeQuestion("  Qual   a TAXA\nfixa ?! ")).toBe(
			"qual a taxa fixa",
		);
		expect(normalizeQuestion("Qual a taxa fixa...")).toBe("qual a taxa fixa");
	});

	it("muda com data, coleção (corpus), prompt e modelo", () => {
		const base = {
			question: "Qual a taxa?",
			referenceDate: "2026-10-28",
			collection: "corpus_aaa",
			promptVersion: "v1",
			model: "chat-a",
		};
		const key = cacheKey(base);
		expect(cacheKey({ ...base, question: " qual a TAXA" })).toBe(key);
		for (const change of [
			{ referenceDate: "2026-01-01" },
			{ collection: "corpus_bbb" },
			{ promptVersion: "v2" },
			{ model: "chat-b" },
		])
			expect(cacheKey({ ...base, ...change })).not.toBe(key);
	});
});

describe("TtlLru", () => {
	it("expira pela validade e descarta o menos usado", () => {
		let now = 0;
		const lru = new TtlLru<number>(2, 100, () => now);
		lru.set("a", 1);
		lru.set("b", 2);
		lru.get("a"); // "a" vira o mais recente
		lru.set("c", 3); // sai "b"
		expect(lru.get("b")).toBeUndefined();
		expect(lru.get("a")).toBe(1);
		now = 100;
		expect(lru.get("a")).toBeUndefined();
	});
});

describe("CachedQuestionsService", () => {
	it("miss chama o service; hit devolve o mesmo resultado sem chamar", async () => {
		const fake = inner();
		const service = cached(fake);
		const first = await service.ask(ASK);
		const second = await service.ask({
			...ASK,
			question: "  qual a taxa FIXA ",
		});
		expect(fake.ask).toHaveBeenCalledTimes(1);
		expect(first.cached).toBeUndefined();
		expect(second).toEqual({ ...first, cached: true });
	});

	it("sem data, usa hoje na chave e repassa a mesma ao service", async () => {
		const fake = inner();
		await cached(fake).ask({ question: "Qual a taxa?" });
		expect(fake.ask.mock.calls[0][0].referenceDate).toMatch(
			/^\d{4}-\d{2}-\d{2}$/,
		);
	});

	it("reindexação (outra coleção) ou outro modelo invalidam", async () => {
		const fake = inner();
		const service = cached(fake);
		await service.ask(ASK);
		fake.collection = "corpus_bbb";
		await service.ask(ASK);
		fake.model = "chat-b";
		await service.ask(ASK);
		expect(fake.ask).toHaveBeenCalledTimes(3);
	});

	it("a chave usa o PROMPT_VERSION atual", async () => {
		const cache = new TtlLru<never>();
		const set = vi.spyOn(cache, "set");
		await cached(inner(), cache).ask(ASK);
		expect(set.mock.calls[0][0]).toBe(
			cacheKey({
				...ASK,
				collection: "corpus_aaa",
				promptVersion: PROMPT_VERSION,
				model: "chat-a",
			}),
		);
	});

	it("cacheia abstenção legítima (sem evidência)", async () => {
		for (const reason of ["model_abstained", "no_retrieval"]) {
			const fake = inner(reason);
			const service = cached(fake);
			await service.ask(ASK);
			await service.ask(ASK);
			expect(fake.ask).toHaveBeenCalledTimes(1);
		}
	});

	it("não cacheia falha de IA, cota esgotada nem resposta rejeitada", async () => {
		for (const reason of [
			"ai_error",
			"ai_busy",
			"ai_disabled",
			"invalid_model_reply",
			"unknown_citation",
			"answer_without_citation",
		]) {
			const fake = inner(reason);
			const service = cached(fake);
			await service.ask(ASK);
			await service.ask(ASK);
			expect(fake.ask, reason).toHaveBeenCalledTimes(2);
		}
	});

	it("não usa o cache em continuação (com histórico)", async () => {
		const fake = inner("answered", { standaloneQuestion: "Qual a taxa?" });
		const service = cached(fake);
		const history = [
			{ question: "Oi", answer: "Olá", action: "responder" as const },
		];
		await service.ask({ ...ASK, history });
		await service.ask({ ...ASK, history });
		expect(fake.ask).toHaveBeenCalledTimes(2);
	});

	it("sem coleção ativa, não cacheia", async () => {
		const fake = inner();
		fake.collection = null;
		const service = cached(fake);
		await service.ask(ASK);
		await service.ask(ASK);
		expect(fake.ask).toHaveBeenCalledTimes(2);
	});

	it("hit reemite o retrieval guardado; callback que lança não muda nada", async () => {
		const service = cached(inner());
		const live: StepEvent[] = [];
		await service.ask(ASK, (s) => live.push(s));
		const replay: StepEvent[] = [];
		await service.ask(ASK, (s) => replay.push(s));
		expect(replay).toEqual(live);
		await expect(
			service.ask(ASK, () => {
				throw new Error("cliente caiu");
			}),
		).resolves.toMatchObject({ cached: true });
	});
});

describe("CachedQuestionsService: modos", () => {
	it("ensemble ligado e desligado não dividem entrada (o nome do modelo muda a chave)", async () => {
		const shared = new TtlLru<never>();
		const single = inner();
		const ensemble = { ...inner(), model: "ensemble:a+b+c" };
		const input = { question: "Qual a taxa?", referenceDate: "2026-10-28" };
		await cached(single, shared).ask(input);
		await cached(ensemble, shared).ask(input);
		expect(single.ask).toHaveBeenCalledTimes(1);
		expect(ensemble.ask).toHaveBeenCalledTimes(1);
		// Na segunda vez, cada modo acerta o próprio cache
		await cached(ensemble, shared).ask(input);
		expect(ensemble.ask).toHaveBeenCalledTimes(1);
	});
});
