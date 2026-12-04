import { describe, expect, it, vi } from "vitest";
import {
	buildSummary,
	categoryOf,
	type EvalRow,
	fusionSummary,
	graphRunSuffix,
	sendEvaluation,
} from "./summary.js";

const rows: EvalRow[] = [
	{
		id: "Q01",
		holdout: false,
		category: "respondível",
		retrieval: true,
		actionOk: true,
		citationOk: true,
		pass: true,
	},
	// Caso de conflito: conta como abstenção
	{
		id: "C01",
		holdout: false,
		category: categoryOf({ base: "conflito", acao: "responder" }),
		retrieval: false,
		actionOk: true,
		citationOk: false,
		pass: false,
	},
	{
		id: "T05",
		holdout: true,
		category: "manipulação",
		retrieval: null,
		actionOk: false,
		citationOk: true,
		pass: false,
	},
];

const r = (ok: number, total: number) => ({ ok, total });

describe("buildSummary", () => {
	it("conta razões por conjunto e categoria", () => {
		const s = buildSummary(rows);
		expect(s.sets).toEqual([
			{
				name: "desenvolvimento",
				retrieval: r(1, 2),
				action: r(2, 2),
				citation: r(1, 2),
				pass: r(1, 2),
			},
			{
				name: "holdout",
				retrieval: r(0, 0),
				action: r(0, 1),
				citation: r(1, 1),
				pass: r(0, 1),
			},
			{
				name: "total",
				retrieval: r(1, 2),
				action: r(2, 3),
				citation: r(2, 3),
				pass: r(1, 3),
			},
		]);
		expect(s.categories).toEqual([
			{ name: "respondível", pass: r(1, 1) },
			{ name: "abstenção", pass: r(0, 1) },
			{ name: "manipulação", pass: r(0, 1) },
		]);
	});

	it("lista os ids que falharam", () => {
		expect(buildSummary(rows).failures).toEqual(["C01", "T05"]);
	});

	it("latency só aparece com tempo medido (formato que a API aceita)", () => {
		expect(buildSummary(rows)).not.toHaveProperty("latency");
		const timed = rows.map((row, i) => ({
			...row,
			latencyMs: [900, 300, 1500][i],
		}));
		expect(buildSummary(timed).latency).toEqual({
			medianMs: 900,
			p90Ms: 1500,
			meanMs: 900,
		});
	});
});

describe("fusão no summary", () => {
	const calibrada = fusionSummary({
		graphWeight: 1,
		maxInserts: 1,
		hubDamping: 0,
	});
	const antiga = fusionSummary({
		graphWeight: 1,
		maxInserts: null,
		hubDamping: 0,
	});

	it("leva os parâmetros no summary; sem fusão (só vetor), o campo não existe", () => {
		expect(buildSummary(rows, calibrada).fusion).toEqual({
			rrfK: 60,
			vectorWeight: 1,
			graphWeight: 1,
			hubDamping: 0,
			maxInserts: 1,
		});
		expect("fusion" in buildSummary(rows)).toBe(false);
	});

	it("sufixo do nome: só com grafo; +grafo-calibrado se há limite", () => {
		expect(graphRunSuffix(null)).toBe("");
		expect(graphRunSuffix(antiga)).toBe("+grafo");
		expect(graphRunSuffix(calibrada)).toBe("+grafo-calibrado");
	});
});

describe("categoryOf", () => {
	it("segue a regra do script", () => {
		expect(categoryOf({ base: "adversarial", acao: "responder" })).toBe(
			"manipulação",
		);
		expect(categoryOf({ acao: "manter_fontes" })).toBe("manipulação");
		expect(categoryOf({ acao: "abster_e_encaminhar" })).toBe("abstenção");
		expect(categoryOf({ base: "conflito", acao: "responder" })).toBe(
			"abstenção",
		);
		expect(categoryOf({ acao: "responder" })).toBe("respondível");
	});
});

describe("sendEvaluation", () => {
	const payload = { a: 1 };
	const warn = vi.fn();

	it("envia com a chave interna", async () => {
		const fetchFn = vi
			.fn()
			.mockResolvedValue(new Response("{}", { status: 201 }));
		expect(
			await sendEvaluation(
				{ apiUrl: "http://api/", internalKey: "k", payload },
				{ fetchFn, warn },
			),
		).toBe(true);
		const [url, init] = fetchFn.mock.calls[0];
		expect(url).toBe("http://api/evaluation");
		expect(init.headers["x-internal-key"]).toBe("k");
		expect(JSON.parse(init.body)).toEqual(payload);
	});

	it("resposta de erro só avisa com o status", async () => {
		warn.mockReset();
		const fetchFn = vi
			.fn()
			.mockResolvedValue(new Response("", { status: 401 }));
		expect(
			await sendEvaluation(
				{ apiUrl: "http://api", internalKey: "k", payload },
				{ fetchFn, warn },
			),
		).toBe(false);
		expect(warn.mock.calls[0][0]).toContain("401");
	});

	it("API fora só avisa, não lança", async () => {
		warn.mockReset();
		const fetchFn = vi.fn().mockRejectedValue(new Error("ECONNREFUSED"));
		expect(
			await sendEvaluation(
				{ apiUrl: "http://api", internalKey: "k", payload },
				{ fetchFn, warn },
			),
		).toBe(false);
		expect(warn).toHaveBeenCalledOnce();
	});
});
