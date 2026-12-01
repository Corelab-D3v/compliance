import Fastify, { type FastifyInstance } from "fastify";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { ForbiddenError, UnauthorizedError } from "@/core/errors/index.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import securityEventsPlugin from "./security-events.plugin.js";

const tick = () => new Promise((r) => setImmediate(r));

describe("security-events plugin", () => {
	let fastify: FastifyInstance;
	const record = vi.fn();

	beforeAll(async () => {
		fastify = Fastify();
		await fastify.register(errorHandlerPlugin);
		await fastify.register(securityEventsPlugin, { record });
		fastify.get("/health", async (_req, reply) => reply.status(404).send());
		fastify.get("/docs/json", async (_req, reply) => reply.status(404).send());
		fastify.post("/interaction", async () => {
			throw new UnauthorizedError();
		});
		fastify.patch("/handoff/:id", async () => {
			throw new ForbiddenError();
		});
		fastify.get("/limited", async (_req, reply) => reply.status(429).send());
		fastify.post("/document", async (_req, reply) => reply.status(422).send());
		fastify.post("/handoff/:id/attachment", async (_req, reply) =>
			reply.status(422).send(),
		);
		fastify.post("/conversation/:id/attachment", async (_req, reply) =>
			reply.status(422).send(),
		);
		fastify.post("/outra", async (_req, reply) => reply.status(422).send());
		fastify.get("/ok", async () => ({ ok: true }));
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => {
		record.mockReset();
		record.mockResolvedValue(undefined);
	});

	it("404 vira not_found com o path sem query", async () => {
		const res = await fastify.inject({
			url: `/wp-admin/${"x".repeat(300)}?key=segredo`,
		});
		expect(res.statusCode).toBe(404);
		await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(1));
		const event = record.mock.calls[0][0];
		expect(event).toEqual({
			ip: "127.0.0.1",
			type: "not_found",
			method: "GET",
			path: `/wp-admin/${"x".repeat(190)}`,
			status: 404,
		});
		expect(event.path).toHaveLength(200);
		expect(event.path).not.toContain("segredo");
	});

	it("401, 403, 429 e 422 de upload viram eventos; 422 de outra rota não", async () => {
		await fastify.inject({ method: "POST", url: "/interaction" });
		// Ação de admin sem a claim conta como chave errada (força bruta)
		await fastify.inject({
			method: "PATCH",
			url: "/handoff/0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
		});
		await fastify.inject({ url: "/limited" });
		await fastify.inject({ method: "POST", url: "/document?x=1" });
		await fastify.inject({
			method: "POST",
			url: "/handoff/0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11/attachment",
		});
		await fastify.inject({
			method: "POST",
			url: "/conversation/0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11/attachment",
		});
		await fastify.inject({ method: "POST", url: "/outra" });
		await fastify.inject({ url: "/ok" });
		await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(6));
		await tick();
		expect(record.mock.calls.map(([e]) => [e.type, e.status])).toEqual([
			["bad_key", 401],
			["bad_key", 403],
			["rate_limited", 429],
			["upload_rejected", 422],
			["upload_rejected", 422],
			["upload_rejected", 422],
		]);
	});

	it("upload_rejected leva o x-client-ip só quando vem com a chave interna", async () => {
		const url = "/conversation/0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11/attachment";
		await fastify.inject({
			method: "POST",
			url,
			headers: { "x-client-ip": "200.9.9.9" },
		});
		await fastify.inject({
			method: "POST",
			url,
			headers: {
				"x-client-ip": "200.1.2.3",
				"x-internal-key": "test-internal-key-0123456789abcdef",
			},
		});
		await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(2));
		expect(record.mock.calls.map(([e]) => e.ip)).toEqual([
			"127.0.0.1",
			"200.1.2.3",
		]);
	});

	it("IP com mais de 45 caracteres não é gravado; com 45 é", async () => {
		await fastify.inject({ url: "/nao-existe", remoteAddress: "a".repeat(46) });
		await fastify.inject({ url: "/nao-existe", remoteAddress: "b".repeat(45) });
		await vi.waitFor(() => expect(record).toHaveBeenCalledTimes(1));
		await tick();
		expect(record).toHaveBeenCalledTimes(1);
		expect(record.mock.calls[0][0].ip).toBe("b".repeat(45));
	});

	it("/health não gera evento", async () => {
		expect((await fastify.inject({ url: "/health" })).statusCode).toBe(404);
		await fastify.inject({ url: "/ready" });
		await fastify.inject({ url: "/docs/json" });
		await tick();
		await tick();
		expect(record).not.toHaveBeenCalled();
	});

	it("falha ao gravar não muda a resposta", async () => {
		record.mockRejectedValue(new Error("banco fora"));
		const res = await fastify.inject({ url: "/nao-existe" });
		expect(res.statusCode).toBe(404);
		await vi.waitFor(() => expect(record).toHaveBeenCalled());
		record.mockImplementation(() => {
			throw new Error("síncrono");
		});
		expect((await fastify.inject({ url: "/nao-existe" })).statusCode).toBe(404);
		await tick();
	});
});
