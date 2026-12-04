import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { loadCorpus } from "@/infra/corpus/parse.js";
import { DEFAULT_FUSION } from "@/modules/questions/services/graph-retrieval.js";
import { fakeEmbedder } from "@/testing/fakes.js";
import perguntas from "../../eval/perguntas.json" with { type: "json" };
import {
	measureRetrieval,
	memoEmbedder,
	pickConfig,
	type RetrievalCase,
	retrievalConfigs,
	retrievalReport,
} from "./retrieval-only.js";

const corpora = async () => {
	const load = (dir: string) => loadCorpus(path.resolve(dir));
	return {
		oficial: await load("corpus"),
		adversarial: await load("eval/corpus-adversarial"),
		conflito: await load("eval/corpus-conflito"),
		futuro: await load("eval/corpus-futuro"),
	};
};
const cases = perguntas as RetrievalCase[];
const configs = retrievalConfigs(DEFAULT_FUSION);

describe("avaliação só de recuperação (embedding falso, sem chat)", () => {
	it("mede todas as configurações com um embedding por pergunta; continuação sem reescrita fica fora", async () => {
		const embed = vi.fn(fakeEmbedder.embed);
		const embedder = memoEmbedder({ model: "fake", embed });
		const { rows, skipped } = await measureRetrieval({
			embedder,
			cases,
			corpora: await corpora(),
			configs,
			topK: 4,
		});
		const followUps = cases.filter((q) => q.exige_reescrita).map((q) => q.id);
		expect(skipped.map((s) => s.id)).toEqual(followUps);
		expect(rows).toHaveLength(cases.length - followUps.length);
		// Todas as perguntas numa chamada só
		const queries = embed.mock.calls.filter(([, kind]) => kind === "query");
		expect(queries).toHaveLength(1);
		expect(queries[0][0]).toHaveLength(
			new Set(rows.map((r) => r.question)).size,
		);
		for (const r of rows) {
			expect(r.measures).toHaveLength(configs.length);
			// Só vetor nunca insere; limite 0 também não
			expect(r.measures[0].inserted).toEqual([]);
			configs.forEach((c, i) => {
				if (c.fusion?.maxInserts === 0)
					expect(r.measures[i].inserted).toEqual([]);
				if (c.fusion?.maxInserts === 1)
					expect(r.measures[i].inserted.length).toBeLessThanOrEqual(1);
			});
			if (!r.expected) expect(r.measures[0].found).toBeNull();
		}
		// Com as envs no padrão, a coluna "grafo" é a busca híbrida de hoje: o grafo traz o que o vetor falso não traz
		const gained = rows.filter(
			(r) => !r.measures[0].found && r.measures[1].found,
		);
		expect(gained.map((r) => r.id)).toEqual(
			expect.arrayContaining(["Q01", "N01"]),
		);

		const report = retrievalReport(rows, configs, skipped).join("\n");
		expect(report).toContain("← escolhida");
		expect(report).toContain("F01 (continuação que exige reescrita");
	});

	it("com reescrita (EVAL_MODEL), a continuação é medida com a pergunta reescrita", async () => {
		const rewrite = vi.fn(async (q: RetrievalCase) =>
			q.exige_reescrita ? "Qual o prazo para pedir resgate?" : null,
		);
		const followUp = cases.filter((q) => q.exige_reescrita);
		const { rows, skipped } = await measureRetrieval({
			embedder: fakeEmbedder,
			cases: followUp,
			corpora: await corpora(),
			configs: configs.slice(0, 2),
			topK: 4,
			rewrite,
		});
		expect(skipped).toEqual([]);
		expect(rows.map((r) => r.question)).toEqual(
			followUp.map(() => "Qual o prazo para pedir resgate?"),
		);
	});

	it("memoEmbedder: texto repetido não é embedado de novo", async () => {
		const embed = vi.fn(fakeEmbedder.embed);
		const memo = memoEmbedder({ model: "fake", embed });
		const a = await memo.embed(["x", "y", "x"], "passage");
		const b = await memo.embed(["y", "z"], "passage");
		expect(embed.mock.calls.map(([t]) => t)).toEqual([["x", "y"], ["z"]]);
		expect(b[0]).toEqual(a[1]);
	});

	it("regra de escolha: recuperação, depois MRR, depois menos inserções inúteis", () => {
		const row = (found: boolean, rank: number | null, inserted: string[]) => ({
			found,
			rank,
			inserted,
		});
		const dev = [
			{
				id: "a",
				holdout: false,
				category: "respondível" as const,
				expected: "x#1",
				question: "?",
				measures: [row(true, 3, []), row(true, 1, ["y#1"]), row(true, 1, [])],
			},
		];
		const three = configs.slice(0, 3);
		expect(pickConfig(dev, three).i).toBe(2);
	});
});
