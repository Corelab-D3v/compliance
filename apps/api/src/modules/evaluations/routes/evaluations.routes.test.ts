import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { container } from "@/core/di/container.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import swaggerPlugin from "@/infra/plugins/swagger.plugin.js";
import { EvaluationsController } from "@/modules/evaluations/controllers/evaluations.controller.js";
import type { IEvaluationsService } from "@/modules/evaluations/interfaces/evaluations.service.interface.js";
import { evaluationsRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";
const id = "1c7f4b63-7b4f-4f2e-8e1f-3f4b2d8c0f22";
const r = (ok: number, total: number) => ({ ok, total });
const set = (name: string) => ({
	name,
	retrieval: r(18, 18),
	action: r(21, 21),
	citation: r(21, 21),
	pass: r(21, 21),
});
const summary = {
	sets: [set("desenvolvimento"), set("holdout"), set("total")],
	categories: [
		{ name: "respondível", pass: r(12, 12) },
		{ name: "abstenção", pass: r(5, 5) },
		{ name: "manipulação", pass: r(4, 4) },
	],
	failures: [],
};
const meta = {
	promptVersion: "v3",
	chatModel: "nvidia/nemotron",
	embedModel: "nvidia/embed",
	topK: 6,
	corpusHash: "abc123",
};
const valid = { ...meta, summary, report: { rows: [], future: { x: 1 } } };
const row = {
	id,
	createdAt: new Date("2026-11-29T12:00:00Z"),
	...meta,
	summary,
	r2Key: "evaluations/x.json",
};

describe("evaluations routes", () => {
	let fastify: FastifyInstance;
	const service = {
		create: vi.fn(),
		list: vi.fn(),
		latest: vi.fn(),
		reportUrl: vi.fn(),
		compare: vi.fn(),
		compareOptions: vi.fn(),
	};

	beforeAll(async () => {
		container.register({
			evaluationsController: asValue(
				new EvaluationsController({
					evaluationsService: service as unknown as IEvaluationsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await fastify.register(evaluationsRoutes, { prefix: "/evaluation" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	const post = (payload: unknown, headers: Record<string, string> = {}) =>
		fastify.inject({
			method: "POST",
			url: "/evaluation",
			payload: payload as object,
			headers,
		});

	it("POST sem chave ou com chave errada é 401", async () => {
		for (const headers of [{}, { "x-internal-key": "errada" }] as Record<
			string,
			string
		>[])
			expect((await post(valid, headers)).statusCode).toBe(401);
		expect(service.create).not.toHaveBeenCalled();
	});

	it("POST com resumo inválido é 400", async () => {
		const negative = {
			...valid,
			summary: {
				...summary,
				sets: [{ ...set("total"), pass: r(-1, 21) }, ...summary.sets.slice(1)],
			},
		};
		const missingSet = {
			...valid,
			summary: { ...summary, sets: summary.sets.slice(0, 2) },
		};
		for (const payload of [negative, missingSet]) {
			const res = await post(payload, { "x-internal-key": KEY });
			expect(res.statusCode).toBe(400);
		}
		expect(service.create).not.toHaveBeenCalled();
	});

	it("POST válido é 201 e repassa o relatório como veio", async () => {
		service.create.mockResolvedValue(row);
		const res = await post(valid, { "x-internal-key": KEY });
		expect(res.statusCode).toBe(201);
		expect(res.json()).toEqual({
			id,
			createdAt: "2026-11-29T12:00:00.000Z",
			...meta,
			summary,
		});
		expect(service.create.mock.calls[0][0].report).toEqual(valid.report);
	});

	it("resumo com latency grava e volta no GET; sem latency continua válido", async () => {
		const latency = { medianMs: 2300, p90Ms: 4100, meanMs: 2600 };
		const timed = { ...summary, latency };
		service.create.mockResolvedValue({ ...row, summary: timed });
		const res = await post(
			{ ...valid, summary: timed },
			{ "x-internal-key": KEY },
		);
		expect(res.statusCode).toBe(201);
		expect(service.create.mock.calls[0][0].summary.latency).toEqual(latency);
		expect(res.json().summary.latency).toEqual(latency);

		service.latest.mockResolvedValue({ ...row, summary: timed });
		const got = await fastify.inject({ url: "/evaluation/latest" });
		expect(got.json().summary.latency).toEqual(latency);

		// Rodada antiga, gravada antes do campo: segue válida no POST e no GET
		service.create.mockResolvedValue(row);
		expect((await post(valid, { "x-internal-key": KEY })).statusCode).toBe(201);
		service.latest.mockResolvedValue(row);
		const old = await fastify.inject({ url: "/evaluation/latest" });
		expect(old.statusCode).toBe(200);
		expect(old.json().summary).not.toHaveProperty("latency");
	});

	it("latency malformado é 400", async () => {
		for (const latency of [
			{ medianMs: -1, p90Ms: 1, meanMs: 1 },
			{ medianMs: 1, p90Ms: 1 },
		]) {
			const res = await post(
				{ ...valid, summary: { ...summary, latency } },
				{ "x-internal-key": KEY },
			);
			expect(res.statusCode).toBe(400);
		}
		expect(service.create).not.toHaveBeenCalled();
	});

	it("relatório de 1,5 MB passa (acima do limite padrão de 1 MiB)", async () => {
		service.create.mockResolvedValue(row);
		const res = await post(
			{ ...valid, report: "x".repeat(1.5 * 1024 * 1024) },
			{ "x-internal-key": KEY },
		);
		expect(res.statusCode).toBe(201);
	});

	it("relatório acima de 2 MB é 413", async () => {
		const big = { ...valid, report: "x".repeat(2 * 1024 * 1024) };
		const res = await post(big, { "x-internal-key": KEY });
		expect(res.statusCode).toBe(413);
		expect(service.create).not.toHaveBeenCalled();
	});

	it("GET /evaluation/latest é 200", async () => {
		service.latest.mockResolvedValue(row);
		const res = await fastify.inject({ url: "/evaluation/latest" });
		expect(res.statusCode).toBe(200);
		expect(res.json().id).toBe(id);
		expect(res.json().r2Key).toBeUndefined();
	});

	it("/evaluation/latest não cai em /:id/report", async () => {
		service.latest.mockResolvedValue(row);
		await fastify.inject({ url: "/evaluation/latest" });
		expect(service.reportUrl).not.toHaveBeenCalled();
		const res = await fastify.inject({ url: "/evaluation/latest/report" });
		expect(res.statusCode).toBe(400);
		expect(service.reportUrl).not.toHaveBeenCalled();
	});

	it("GET /evaluation lista paginado", async () => {
		service.list.mockResolvedValue({
			data: [row],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		const res = await fastify.inject({ url: "/evaluation?page=1&limit=20" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({ page: 1, limit: 20 });
	});

	it("GET /evaluation/:id/report redireciona para o R2", async () => {
		service.reportUrl.mockResolvedValue("https://r2.example/signed");
		const res = await fastify.inject({ url: `/evaluation/${id}/report` });
		expect(res.statusCode).toBe(302);
		expect(res.headers.location).toBe("https://r2.example/signed");
	});

	it("documenta as rotas no OpenAPI", () => {
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(Object.keys(spec.paths)).toEqual(
			expect.arrayContaining([
				"/evaluation",
				"/evaluation/latest",
				"/evaluation/{id}/report",
				"/evaluation/compare",
			]),
		);
	});

	describe("GET /evaluation/compare/options", () => {
		it("devolve as opções do serviço e documenta com exemplo", async () => {
			service.compareOptions.mockResolvedValue([
				{
					id,
					createdAt: new Date("2026-12-04T23:27:00Z"),
					label: "Claude Sonnet 5.5 · v14 · vetor + grafo calibrado · 53/55",
					model: "Claude Sonnet 5.5",
					promptVersion: "v14",
					retrievalMode: "vetor+grafo",
					graphCalibration: "calibrado",
					pass: r(53, 55),
					questionCount: 55,
					questionSet: "9f2c41ab",
				},
			]);
			const res = await fastify.inject({ url: "/evaluation/compare/options" });
			expect(res.statusCode).toBe(200);
			expect(res.json()[0].label).toContain("Claude Sonnet 5.5");
			const spec = fastify.swagger() as {
				paths: Record<string, { get: { responses: Record<string, unknown> } }>;
			};
			expect(
				JSON.stringify(
					spec.paths["/evaluation/compare/options"].get.responses["200"],
				),
			).toContain("Gemini 2.5 Flash");
		});
	});

	describe("GET /evaluation/compare", () => {
		const id2 = "2c7f4b63-7b4f-4f2e-8e1f-3f4b2d8c0f22";
		const ids = (n: number) =>
			Array.from(
				{ length: n },
				(_, i) => `${i}c7f4b63-7b4f-4f2e-8e1f-3f4b2d8c0f22`,
			).join(",");
		const comparison = {
			runs: [
				{
					id,
					createdAt: new Date("2026-11-29T12:00:00Z"),
					name: "v3",
					chatModel: "nvidia/nemotron",
					embedModel: "nvidia/embed",
					topK: 6,
					retrievalMode: null,
					ensembleMembers: null,
					fusion: null,
					graphCalibration: null,
					totals: {
						pass: r(21, 21),
						action: r(21, 21),
						citation: r(21, 21),
						retrieval: r(18, 18),
					},
					latency: { total: null, generation: null },
					categories: summary.categories,
					questionCount: 21,
					questionSet: "a1b2c3d4",
					reportAvailable: true,
				},
			],
			sameQuestionSet: true,
			questions: [
				{
					id: "Q01",
					question: null,
					category: null,
					results: [null, { pass: true, action: "responder", failure: null }],
					differs: false,
				},
			],
		};

		it("2 e 4 ids passam na ordem pedida", async () => {
			service.compare.mockResolvedValue(comparison);
			const res = await fastify.inject({
				url: `/evaluation/compare?ids=${id},${id2}`,
			});
			expect(res.statusCode).toBe(200);
			expect(service.compare).toHaveBeenCalledWith([id, id2]);
			expect(res.json().runs[0].createdAt).toBe("2026-11-29T12:00:00.000Z");
			expect(res.json().questions[0].results[0]).toBeNull();
			await fastify.inject({ url: `/evaluation/compare?ids=${ids(4)}` });
			expect(service.compare).toHaveBeenLastCalledWith(ids(4).split(","));
		});

		it("sem ids vai para o padrão (undefined)", async () => {
			service.compare.mockResolvedValue(comparison);
			const res = await fastify.inject({ url: "/evaluation/compare" });
			expect(res.statusCode).toBe(200);
			expect(service.compare).toHaveBeenCalledWith(undefined);
		});

		it("1 id, 5 ids, repetidos, vazio ou não-uuid é 400", async () => {
			for (const q of [
				`ids=${id}`,
				`ids=${ids(5)}`,
				`ids=${id},${id}`,
				"ids=",
				`ids=${id},abc`,
			]) {
				const res = await fastify.inject({ url: `/evaluation/compare?${q}` });
				expect(res.statusCode, q).toBe(400);
			}
			expect(service.compare).not.toHaveBeenCalled();
		});

		it("id inexistente é 404", async () => {
			const { NotFoundError } = await import("@/core/errors/index.js");
			service.compare.mockRejectedValue(new NotFoundError("Evaluation", id2));
			const res = await fastify.inject({
				url: `/evaluation/compare?ids=${id},${id2}`,
			});
			expect(res.statusCode).toBe(404);
			expect(res.json().message).toContain(id2);
		});

		it("OpenAPI traz o exemplo da resposta", () => {
			const spec = fastify.swagger() as {
				paths: Record<string, { get: { responses: Record<string, unknown> } }>;
			};
			const ok = JSON.stringify(
				spec.paths["/evaluation/compare"].get.responses["200"],
			);
			expect(ok).toContain("compliance-v5+grafo+claude-sonnet-5-5");
		});
	});
});
