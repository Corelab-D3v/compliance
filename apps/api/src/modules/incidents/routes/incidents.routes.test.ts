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
import { NotFoundError } from "@/core/errors/index.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import swaggerPlugin from "@/infra/plugins/swagger.plugin.js";
import { IncidentsController } from "@/modules/incidents/controllers/incidents.controller.js";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import { ADMIN, registerFakeAuth } from "@/testing/fake-auth.js";
import { incidentsRoutes } from "./index.js";

const id = "2d8f5c74-8c5f-4f3e-9f2a-4a5c3e9d1f33";
const now = new Date("2026-11-29T12:00:00Z");
const incident = {
	id,
	createdAt: now,
	rule: "varredura",
	ip: "203.0.113.9",
	eventCount: 25,
	windowStart: new Date(now.getTime() - 60_000),
	windowEnd: now,
	sample: [
		{
			createdAt: now.toISOString(),
			type: "not_found",
			method: "GET",
			path: "/wp-admin",
			status: 404,
		},
	],
	summary: "IP 203.0.113.9 fez 25 requisições a rotas inexistentes.",
	whereToLook: `GET /incident/${id} e os logs da API`,
	immediateAction: "Bloquear o IP no proxy se continuar.",
	aiGenerated: false,
	status: "open",
	emailedAt: null,
};

describe("incidents routes", () => {
	let fastify: FastifyInstance;
	const service = { list: vi.fn(), getById: vi.fn(), update: vi.fn() };

	beforeAll(async () => {
		container.register({
			incidentsController: asValue(
				new IncidentsController({
					incidentsService: service as unknown as IIncidentsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(incidentsRoutes, { prefix: "/incident" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("lista com filtro de status", async () => {
		service.list.mockResolvedValue({
			data: [incident],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		const res = await fastify.inject({ url: "/incident?status=open" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			status: "open",
			page: 1,
			limit: 20,
		});
		expect(res.json().data[0]).toMatchObject({
			rule: "varredura",
			windowEnd: now.toISOString(),
		});
		expect(
			(await fastify.inject({ url: "/incident?status=fechado" })).statusCode,
		).toBe(400);
	});

	it("período (from/to) chega ao service com status, q e página; inválido é 400", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 2, limit: 20, totalPages: 0 },
		});
		const res = await fastify.inject({
			url: "/incident?status=open&q=varredura&page=2&from=2026-11-01&to=2026-11-30",
		});
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			status: "open",
			q: "varredura",
			page: 2,
			limit: 20,
			from: "2026-11-01",
			to: "2026-11-30",
		});
		service.list.mockClear();
		for (const q of [
			"from=2026-02-30",
			"from=2026-11-02&to=2026-11-01",
			"from=2026-01-01&to=2027-01-03",
		])
			expect((await fastify.inject({ url: `/incident?${q}` })).statusCode).toBe(
				400,
			);
		expect(service.list).not.toHaveBeenCalled();
	});

	it("404 quando não existe", async () => {
		service.getById.mockRejectedValue(new NotFoundError("Incident", id));
		expect((await fastify.inject({ url: `/incident/${id}` })).statusCode).toBe(
			404,
		);
	});

	it("PATCH com status inválido é 400; válido devolve o incidente", async () => {
		const bad = await fastify.inject({
			method: "PATCH",
			url: `/incident/${id}`,
			headers: ADMIN,
			payload: { status: "closed" },
		});
		expect(bad.statusCode).toBe(400);
		expect(service.update).not.toHaveBeenCalled();

		service.update.mockResolvedValue({
			...incident,
			status: "acknowledged",
			updatedBy: "admin-1",
		});
		const ok = await fastify.inject({
			method: "PATCH",
			url: `/incident/${id}`,
			headers: ADMIN,
			payload: { status: "acknowledged" },
		});
		expect(ok.statusCode).toBe(200);
		expect(service.update).toHaveBeenCalledWith(
			id,
			{ status: "acknowledged" },
			"admin-1",
		);
		expect(ok.json().status).toBe("acknowledged");
		expect(ok.body).not.toContain("admin-1");
	});

	it("documenta as rotas no OpenAPI", () => {
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(Object.keys(spec.paths)).toEqual(
			expect.arrayContaining(["/incident", "/incident/{id}"]),
		);
	});
});

describe("incidents routes: IP mascarado", () => {
	let fastify: FastifyInstance;
	const service = { list: vi.fn(), getById: vi.fn(), update: vi.fn() };

	beforeAll(async () => {
		container.register({
			incidentsController: asValue(
				new IncidentsController({
					incidentsService: service as unknown as IIncidentsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(incidentsRoutes, { prefix: "/incident" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());

	it("GET lista, GET :id e PATCH não devolvem o IP completo", async () => {
		service.list.mockResolvedValue({
			data: [incident],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		service.getById.mockResolvedValue(incident);
		service.update.mockResolvedValue({ ...incident, status: "resolved" });
		const responses = [
			await fastify.inject({ url: "/incident" }),
			await fastify.inject({ url: `/incident/${id}` }),
			await fastify.inject({
				method: "PATCH",
				url: `/incident/${id}`,
				headers: ADMIN,
				payload: { status: "resolved" },
			}),
		];
		for (const res of responses) {
			expect(res.statusCode).toBe(200);
			expect(res.body).not.toContain("203.0.113.9");
			expect(res.body).toContain("203.0.113.x");
		}
		expect(responses[1].json().summary).toBe(
			"IP 203.0.113.x fez 25 requisições a rotas inexistentes.",
		);
	});
});
