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
		await fastify.register(evaluationsRoutes, { prefix: "/evaluations" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	const post = (payload: unknown, headers: Record<string, string> = {}) =>
		fastify.inject({
			method: "POST",
			url: "/evaluations",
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

	it("GET /evaluations/latest é 200", async () => {
		service.latest.mockResolvedValue(row);
		const res = await fastify.inject({ url: "/evaluations/latest" });
		expect(res.statusCode).toBe(200);
		expect(res.json().id).toBe(id);
		expect(res.json().r2Key).toBeUndefined();
	});

	it("/evaluations/latest não cai em /:id/report", async () => {
		service.latest.mockResolvedValue(row);
		await fastify.inject({ url: "/evaluations/latest" });
		expect(service.reportUrl).not.toHaveBeenCalled();
		const res = await fastify.inject({ url: "/evaluations/latest/report" });
		expect(res.statusCode).toBe(400);
		expect(service.reportUrl).not.toHaveBeenCalled();
	});

	it("GET /evaluations lista paginado", async () => {
		service.list.mockResolvedValue({
			data: [row],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		const res = await fastify.inject({ url: "/evaluations?page=1&limit=20" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({ page: 1, limit: 20 });
	});

	it("GET /evaluations/:id/report redireciona para o R2", async () => {
		service.reportUrl.mockResolvedValue("https://r2.example/signed");
		const res = await fastify.inject({ url: `/evaluations/${id}/report` });
		expect(res.statusCode).toBe(302);
		expect(res.headers.location).toBe("https://r2.example/signed");
	});

	it("documenta as rotas no OpenAPI", () => {
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(Object.keys(spec.paths)).toEqual(
			expect.arrayContaining([
				"/evaluations/",
				"/evaluations/latest",
				"/evaluations/{id}/report",
			]),
		);
	});
});
