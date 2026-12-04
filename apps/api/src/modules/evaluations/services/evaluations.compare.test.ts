import { describe, expect, it } from "vitest";
import type { EvaluationRow } from "@/infra/db/schema/index.js";
import { ComparisonSchema } from "@/modules/evaluations/schemas/index.js";
import {
	buildComparison,
	latestPerMode,
	modelLabel,
	optionOf,
} from "./evaluations.compare.js";

const r = (ok: number, total: number) => ({ ok, total });
const summary = (pass: number, latency?: object) => ({
	sets: ["desenvolvimento", "holdout", "total"].map((name) => ({
		name,
		retrieval: r(9, 10),
		action: r(10, 10),
		citation: r(10, 10),
		pass: r(pass, 10),
	})),
	categories: [{ name: "respondível", pass: r(pass, 10) }],
	failures: [],
	...(latency && { latency }),
});
let n = 0;
const row = (over: Partial<EvaluationRow> = {}): EvaluationRow => ({
	id: `00000000-0000-4000-8000-${String(n++).padStart(12, "0")}`,
	createdAt: new Date("2026-12-01T00:00:00Z"),
	promptVersion: "compliance-v5",
	chatModel: "nemotron",
	embedModel: "embed",
	topK: 4,
	corpusHash: "h",
	summary: summary(8),
	r2Key: "evaluations/x.json",
	...over,
});
const q = (id: string, pass: boolean, extra: object = {}) => ({
	id,
	pass,
	question: `pergunta ${id}`,
	category: "respondível",
	action: pass ? "responder" : "abster_e_encaminhar",
	reason: pass ? "answered" : "ai_error",
	actionOk: pass,
	citationOk: true,
	factsOk: pass,
	forbiddenOk: true,
	...extra,
});

describe("buildComparison", () => {
	it("2 rodadas: colunas na ordem recebida, perguntas que diferem primeiro", () => {
		const a = row({ promptVersion: "compliance-v5+grafo" });
		const b = row();
		const out = buildComparison([
			{
				row: a,
				report: {
					retrievalMode: "vetor+grafo",
					rows: [q("Q01", true), q("Q02", true), q("Q03", false)],
				},
			},
			{
				row: b,
				report: { rows: [q("Q01", true), q("Q02", false), q("Q03", false)] },
			},
		]);
		expect(ComparisonSchema.parse(out)).toBeTruthy();
		expect(out.runs.map((x) => x.id)).toEqual([a.id, b.id]);
		expect(out.runs[0]).toMatchObject({
			name: "compliance-v5+grafo",
			retrievalMode: "vetor+grafo",
			totals: { pass: r(8, 10), retrieval: r(9, 10) },
			reportAvailable: true,
		});
		expect(out.questions.map((x) => [x.id, x.differs])).toEqual([
			["Q02", true],
			["Q01", false],
			["Q03", false],
		]);
		expect(out.questions[0].results).toEqual([
			{ pass: true, action: "responder", failure: null },
			{
				pass: false,
				action: "abster_e_encaminhar",
				failure: { reason: "ai_error", checks: ["action", "facts"] },
			},
		]);
	});

	it("4 rodadas com ensemble e latência de geração", () => {
		const rows = [row(), row(), row(), row({ chatModel: "ensemble:a + b" })];
		const out = buildComparison(
			rows.map((x, i) => ({
				row: x,
				report: {
					...(i === 3 && { ensemble: { members: ["a", "b"] } }),
					latency: {
						total: { medianMs: 2000, p90Ms: 4000, meanMs: 1, maxMs: 9 },
						generation: { medianMs: 1500, p90Ms: 3000 },
					},
					rows: [q("Q01", i !== 2)],
				},
			})),
		);
		expect(out.runs).toHaveLength(4);
		expect(out.runs[3].ensembleMembers).toEqual(["a", "b"]);
		expect(out.runs[0].ensembleMembers).toBeNull();
		expect(out.runs[0].latency).toEqual({
			total: { medianMs: 2000, p90Ms: 4000 },
			generation: { medianMs: 1500, p90Ms: 3000 },
		});
		expect(out.questions[0].results.map((x) => x?.pass)).toEqual([
			true,
			true,
			false,
			true,
		]);
		expect(out.questions[0].differs).toBe(true);
	});

	it("rodada antiga: sem latência vira null; sem o modo de recuperação é vetor", () => {
		const out = buildComparison([
			{ row: row(), report: { generatedAt: "x", rows: [q("Q01", true)] } },
			// Só o summary tem latência (relatório sem o bloco): usa a do summary, geração null
			{
				row: row({
					summary: summary(8, { medianMs: 10, p90Ms: 20, meanMs: 12 }),
				}),
				report: { rows: [q("Q01", true)] },
			},
		]);
		expect(out.runs[0].latency).toEqual({ total: null, generation: null });
		expect(out.runs[0].retrievalMode).toBe("vetor");
		expect(out.runs[1].latency).toEqual({
			total: { medianMs: 10, p90Ms: 20 },
			generation: null,
		});
	});

	it("graphCalibration: sem grafo, antes da calibração (sem fusion) e calibrado", () => {
		const fusion = {
			rrfK: 60,
			vectorWeight: 1,
			graphWeight: 1,
			hubDamping: 0,
			maxInserts: 1,
		};
		const out = buildComparison([
			{
				row: row(),
				report: { retrievalMode: "vetor", rows: [q("Q01", true)] },
			},
			// Rodada antiga com grafo: sem fusion registrada, é a de antes do limite
			{
				row: row({ promptVersion: "compliance-v5+grafo" }),
				report: { retrievalMode: "vetor+grafo", rows: [q("Q01", true)] },
			},
			// Rodada nova: fusion no summary com limite
			{
				row: row({
					promptVersion: "compliance-v5+grafo-calibrado",
					summary: { ...summary(9), fusion },
				}),
				report: { retrievalMode: "vetor+grafo", rows: [q("Q01", true)] },
			},
		]);
		expect(ComparisonSchema.parse(out)).toBeTruthy();
		expect(out.runs.map((x) => [x.graphCalibration, x.fusion])).toEqual([
			["sem grafo", null],
			["antes da calibração", null],
			["calibrado", fusion],
		]);
	});

	it("pergunta ausente numa rodada é null e não conta para differs", () => {
		const out = buildComparison([
			{ row: row(), report: { rows: [q("Q01", true)] } },
			{ row: row(), report: { rows: [q("Q01", true), q("Q48", false)] } },
		]);
		const q48 = out.questions.find((x) => x.id === "Q48");
		expect(q48?.results[0]).toBeNull();
		expect(q48?.differs).toBe(false);
		expect(q48?.question).toBe("pergunta Q48");
	});

	it("relatório ausente ou malformado não quebra: coluna toda null", () => {
		const out = buildComparison([
			{ row: row(), report: null },
			{ row: row(), report: { rows: [{ id: "Q01" }, q("Q02", true), "lixo"] } },
		]);
		expect(out.runs[0].reportAvailable).toBe(false);
		expect(out.runs[0].retrievalMode).toBeNull();
		expect(out.questions.map((x) => x.id)).toEqual(["Q02"]);
		expect(out.questions[0].results[0]).toBeNull();
	});
});

describe("latestPerMode", () => {
	it("pega a mais recente de cada modo (prompt + modelo), até o máximo", () => {
		const rows = [
			{ id: "1", promptVersion: "v5+grafo+claude", chatModel: "claude" },
			{
				id: "2",
				promptVersion: "v5+grafo+ensemble",
				chatModel: "ensemble:a+b",
			},
			{
				id: "3",
				promptVersion: "v5+grafo+ensemble",
				chatModel: "ensemble:a+b",
			},
			{
				id: "4",
				promptVersion: "v5+grafo+ensemble",
				chatModel: "ensemble:a+c",
			},
			{ id: "5", promptVersion: "v5+grafo", chatModel: "nemotron" },
			{ id: "6", promptVersion: "v5", chatModel: "nemotron" },
			{ id: "7", promptVersion: "v5", chatModel: "nemotron" },
		];
		expect(latestPerMode(rows, 4).map((x) => x.id)).toEqual([
			"1",
			"2",
			"4",
			"5",
		]);
		expect(latestPerMode(rows, 10).map((x) => x.id)).toEqual([
			"1",
			"2",
			"4",
			"5",
			"6",
		]);
	});

	it("mesmo chatModel com nomes diferentes (vetor x grafo) são dois modos", () => {
		const rows = [
			{
				id: "vetor",
				promptVersion: "compliance-v5+claude-sonnet-5-5",
				chatModel: "claude-sonnet-5-5",
			},
			{
				id: "grafo",
				promptVersion: "compliance-v5+grafo+claude-sonnet-5-5",
				chatModel: "claude-sonnet-5-5",
			},
			{
				id: "vetor-antiga",
				promptVersion: "compliance-v5+claude-sonnet-5-5",
				chatModel: "claude-sonnet-5-5",
			},
		];
		expect(latestPerMode(rows, 4).map((x) => x.id)).toEqual(["vetor", "grafo"]);
	});
});

const ids = (n: number) =>
	Array.from({ length: n }, (_, i) =>
		q(`Q${String(i + 1).padStart(2, "0")}`, true),
	);

describe("questionSet e sameQuestionSet", () => {
	const cmp = (...counts: number[]) =>
		buildComparison(
			counts.map((n) => ({ row: row(), report: { rows: ids(n) } })),
		);

	it("mesmo conjunto (em qualquer ordem) tem o mesmo hash; 48 x 55 difere", () => {
		const a = buildComparison([
			{ row: row(), report: { rows: ids(48) } },
			{ row: row(), report: { rows: [...ids(48)].reverse() } },
		]);
		expect(a.runs[0].questionSet).toMatch(/^[0-9a-f]{8}$/);
		expect(a.runs[0].questionSet).toBe(a.runs[1].questionSet);
		expect(a.sameQuestionSet).toBe(true);
		const b = cmp(48, 55);
		expect(b.runs.map((x) => x.questionCount)).toEqual([48, 55]);
		expect(b.runs[0].questionSet).not.toBe(b.runs[1].questionSet);
		expect(b.sameQuestionSet).toBe(false);
		expect(ComparisonSchema.parse(b)).toBeTruthy();
	});

	it("sem relatório: questionSet null, count do summary e sameQuestionSet false", () => {
		const out = buildComparison([
			{ row: row(), report: { rows: ids(10) } },
			{ row: row(), report: null },
		]);
		expect(out.runs[1]).toMatchObject({ questionSet: null, questionCount: 10 });
		expect(out.sameQuestionSet).toBe(false);
	});

	it("categorias vêm por rodada", () => {
		expect(cmp(3, 3).runs.every((x) => x.categories.length > 0)).toBe(true);
	});
});

describe("modelLabel / optionOf", () => {
	it("nomes legíveis", () => {
		expect(modelLabel("claude-sonnet-5-5")).toBe("Claude Sonnet 5.5");
		expect(modelLabel("gemini-2.5-flash@0")).toBe("Gemini 2.5 Flash");
		expect(modelLabel("nvidia/nemotron-3-ultra-550b-a55b")).toBe(
			"Nemotron 3 Ultra",
		);
		expect(
			modelLabel(
				"ensemble:nvidia/nemotron-3-ultra-550b-a55b + gemini-2.5-flash@0 + nvidia/nemotron-3-ultra-550b-a55b@0.7",
			),
		).toBe("Ensemble (3 modelos)");
		expect(modelLabel("modelo-novo")).toBe("modelo-novo");
	});

	it("label completo para Sonnet, Gemini, Nemotron e ensemble", () => {
		const o = (
			promptVersion: string,
			chatModel: string,
			retrievalMode?: string,
			pass = 8,
		) =>
			optionOf(row({ promptVersion, chatModel, summary: summary(pass) }), {
				...(retrievalMode && { retrievalMode }),
				rows: ids(10),
			}).label;
		expect(
			o("compliance-v5+claude-sonnet-5-5", "claude-sonnet-5-5", "vetor", 9),
		).toBe("Claude Sonnet 5.5 · v5 · vetor · 9/10");
		expect(
			o("compliance-v11+gemini-2.5-flash", "gemini-2.5-flash@0", "vetor"),
		).toBe("Gemini 2.5 Flash · v11 · vetor · 8/10");
		expect(
			o("compliance-v5", "nvidia/nemotron-3-ultra-550b-a55b", "vetor"),
		).toBe("Nemotron 3 Ultra · v5 · vetor · 8/10");
		expect(
			o("compliance-v5+grafo+ensemble", "ensemble:a + b + c", "vetor+grafo"),
		).toBe("Ensemble (3 modelos) · v5 · vetor + grafo · 8/10");
	});

	it("grafo calibrado, e rodada sem relatório omite o modo", () => {
		const fusion = {
			rrfK: 60,
			vectorWeight: 1,
			graphWeight: 1,
			hubDamping: 0,
			maxInserts: 1,
		};
		const calibrated = optionOf(
			row({
				promptVersion: "compliance-v14+grafo-calibrado+claude-sonnet-5-5",
				chatModel: "claude-sonnet-5-5",
				summary: { ...summary(8), fusion },
			}),
			{ retrievalMode: "vetor+grafo", rows: ids(10) },
		);
		expect(calibrated.label).toBe(
			"Claude Sonnet 5.5 · v14 · vetor + grafo calibrado · 8/10",
		);
		const bare = optionOf(row({ chatModel: "claude-sonnet-5-5" }), null);
		expect(bare).toMatchObject({
			label: "Claude Sonnet 5.5 · v5 · 8/10",
			questionSet: null,
			questionCount: 10,
		});
	});
});
