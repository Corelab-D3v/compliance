import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import type {
	ActiveModels,
	IModelSettings,
} from "@/infra/ai/model-settings.js";
import { loadCorpus } from "@/infra/corpus/parse.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import type { StepEvent } from "@/modules/questions/schemas/index.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import perguntas from "../../../../eval/perguntas.json" with { type: "json" };
import { CachedQuestionsService } from "./cached-questions.service.js";
import { QuestionsService } from "./questions.service.js";

// Configuração do painel (tempo de execução) chegando ao QuestionsService
const REPLY = { acao: "responder", resposta: "ok", citacoes: ["S1"] };
const member = (model: string) => ({ ...fakeChat(REPLY), model });
const single = member("single");
const a = member("a");
const b = member("b");

const ON_GRAPH = perguntas.find((q) => q.id === "Q01") as {
	pergunta: string;
	data_referencia: string;
};

let active: ActiveModels = { chat: single, ensemble: null, graphRag: true };
const panel: IModelSettings = { current: () => active };
let service: QuestionsService;

beforeAll(async () => {
	service = new QuestionsService({
		embedder: fakeEmbedder,
		chat: fakeChat(REPLY),
		chunksRepository: new MemoryChunksRepository(),
		graphRepository: new MemoryGraphRepository(),
		modelSettings: panel,
		topK: 4,
		collectionBase: "corpus",
		logger: silentLog,
	});
	await service.reindex(await loadCorpus(path.resolve("corpus")));
});

const ask = async (s: { ask: QuestionsService["ask"] } = service) => {
	let via: string[] = [];
	const res = await s.ask(
		{ question: ON_GRAPH.pergunta, referenceDate: ON_GRAPH.data_referencia },
		(step: StepEvent) => {
			if (step.event === "retrieval")
				via = step.data.hits.map((h) => h.via ?? "vetor");
		},
	);
	return { res, via };
};

describe("configuração do painel em tempo de execução", () => {
	it("troca modelo único x ensemble sem reiniciar, e diz qual respondeu", async () => {
		active = { chat: single, ensemble: null, graphRag: true };
		const one = await ask();
		expect(one.res.config).toEqual({
			ensemble: false,
			graphRag: true,
			model: "single",
		});
		expect(single.calls).toHaveLength(1);

		active = { chat: single, ensemble: [a, b], graphRag: true };
		const two = await ask();
		expect(two.res.config).toEqual({
			ensemble: true,
			graphRag: true,
			model: "ensemble:a+b",
		});
		expect(two.res.consensus).toMatchObject({ agreed: 2, total: 2 });
		expect(single.calls).toHaveLength(1);
		expect([a.calls.length, b.calls.length]).toEqual([1, 1]);
		expect(service.model).toBe("ensemble:a+b");
	});

	it("liga e desliga o GraphRAG sem reiniciar", async () => {
		active = { chat: single, ensemble: null, graphRag: true };
		const on = await ask();
		expect(on.via).toContain("grafo");
		active = { ...active, graphRag: false };
		const off = await ask();
		expect(off.via).not.toContain("grafo");
		expect(off.res.config.graphRag).toBe(false);
	});

	it("com o cache, trocar o modo não devolve a resposta do outro", async () => {
		const cached = new CachedQuestionsService({
			uncachedQuestionsService: service,
		});
		active = { chat: single, ensemble: null, graphRag: true };
		await ask(cached);
		active = { ...active, graphRag: false };
		const off = await ask(cached);
		expect(off.res.cached).toBeUndefined();
		expect(off.res.config.graphRag).toBe(false);
		active = { chat: single, ensemble: [a, b], graphRag: false };
		const ens = await ask(cached);
		expect(ens.res.cached).toBeUndefined();
		expect(ens.res.config.ensemble).toBe(true);
		active = { chat: single, ensemble: null, graphRag: false };
		expect((await ask(cached)).res.cached).toBe(true);
	});

	it("sem o painel (npm run eval): só o que veio no construtor, nada da API", async () => {
		const fixed = member("env-chat");
		const evalLike = new QuestionsService({
			embedder: fakeEmbedder,
			chat: fixed,
			chunksRepository: new MemoryChunksRepository(),
			graphRepository: null,
			topK: 4,
			collectionBase: "eval",
			logger: silentLog,
		});
		await evalLike.reindex(await loadCorpus(path.resolve("corpus")));
		const { res } = await ask(evalLike);
		expect(res.config).toEqual({
			ensemble: false,
			graphRag: false,
			model: "env-chat",
		});
		expect(fixed.calls).toHaveLength(1);
	});
});
