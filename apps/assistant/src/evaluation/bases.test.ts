import path from "node:path";
import { describe, expect, it } from "vitest";
import { isoToInt, loadCorpus } from "@/infra/corpus/parse.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import type { StepEvent } from "@/modules/questions/schemas/index.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { withoutDocuments } from "./bases.js";

// As lacunas do kit (documento futuro e remoção de uma fonte) sem NVIDIA: embedder e chat falsos
const QUESTION = "Qual o prazo mínimo para pedir resgate?";

const mount = async (corpus: Awaited<ReturnType<typeof loadCorpus>>) => {
	const repo = new MemoryChunksRepository();
	const service = new QuestionsService({
		embedder: fakeEmbedder,
		// O modelo falso cita o primeiro trecho: mostra o que chegou até ele
		chat: fakeChat({ acao: "responder", resposta: "ok", citacoes: ["S1"] }),
		chunksRepository: repo,
		topK: 4,
		collectionBase: "eval",
		logger: silentLog,
	});
	await service.reindex(corpus);
	/** Documentos vigentes na data (todos, sem corte de top-k) e o que o assistente citou. */
	const ask = async (question: string, referenceDate: string) => {
		const [vector] = await fakeEmbedder.embed([question], "query");
		const valid = await repo.search(vector, isoToInt(referenceDate), 100);
		const steps: StepEvent[] = [];
		const res = await service.ask({ question, referenceDate }, (s) =>
			steps.push(s),
		);
		const shown = steps.flatMap((s) =>
			s.event === "retrieval" ? s.data.hits.map((h) => h.document) : [],
		);
		return {
			valid: new Set(valid.map((h) => h.chunk.document)),
			shown,
			res,
		};
	};
	return ask;
};

describe("eval: documento futuro (corpus-futuro)", () => {
	it("na data antiga a v3 fica fora e vale a v2; depois do início da v3, vale a v3", async () => {
		const ask = await mount(
			await loadCorpus(path.resolve("eval/corpus-futuro")),
		);

		const before = await ask(QUESTION, "2026-10-28");
		expect(before.valid.has("regulamento-v3.md")).toBe(false);
		expect(before.valid.has("regulamento-v2.md")).toBe(true);
		expect(before.shown).not.toContain("regulamento-v3.md");
		expect(before.res.sources[0]).toMatchObject({
			document: "regulamento-v2.md",
			item: "7.2",
		});

		const after = await ask(QUESTION, "2027-02-10");
		expect(after.valid.has("regulamento-v3.md")).toBe(true);
		expect(after.valid.has("regulamento-v2.md")).toBe(false);
		expect(after.res.sources[0]).toMatchObject({
			document: "regulamento-v3.md",
			version: "3.0",
			item: "7.2",
		});
	});

	it("a v3 só existe na cópia de teste, nunca no corpus oficial", async () => {
		const official = await loadCorpus(path.resolve("corpus"));
		expect(
			official.chunks.some((c) => c.document === "regulamento-v3.md"),
		).toBe(false);
	});
});

describe("eval: remoção de uma fonte (sem_documentos)", () => {
	it("a fonte removida não é recuperada nem citada", async () => {
		const official = await loadCorpus(path.resolve("corpus"));
		const ask = await mount(withoutDocuments(official, ["taxas-v1.md"]));

		const { valid, shown, res } = await ask(
			"Qual a taxa fixa de uma aquisição?",
			"2026-10-28",
		);
		expect(valid.size).toBeGreaterThan(0);
		expect(valid.has("taxas-v1.md")).toBe(false);
		expect(shown).not.toContain("taxas-v1.md");
		expect(res.sources.map((s) => s.document)).not.toContain("taxas-v1.md");
	});

	it("não altera o corpus original e sem lista devolve tudo", async () => {
		const official = await loadCorpus(path.resolve("corpus"));
		const total = official.chunks.length;
		withoutDocuments(official, ["taxas-v1.md"]);
		expect(official.chunks).toHaveLength(total);
		expect(withoutDocuments(official).chunks).toHaveLength(total);
	});
});
