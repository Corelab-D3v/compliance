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
import { HandoffsController } from "@/modules/handoffs/controllers/handoffs.controller.js";
import type { IHandoffsService } from "@/modules/handoffs/interfaces/handoffs.service.interface.js";
import { handoffsRoutes } from "./index.js";

const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const now = new Date("2026-11-28T12:00:00Z");
const handoff = {
	id,
	status: "resolved",
	resolution: "Consulte um contador; a base não trata de IR.",
	resolvedAt: now,
	createdAt: now,
	updatedAt: now,
	interaction: {
		id,
		question: "Como declaro no IR?",
		referenceDate: "2026-11-28",
		action: "abster_e_encaminhar",
		answer: "Vou encaminhar.",
		sources: [],
		reason: "model_abstained",
		promptVersion: "compliance-v2",
		model: null,
		latencyMs: 900,
		clientIp: null,
		conversationId: null,
		rewrittenQuestion: null,
		createdAt: now,
	},
};

describe("handoffs routes", () => {
	let fastify: FastifyInstance;
	const service = { list: vi.fn(), getById: vi.fn(), update: vi.fn() };

	beforeAll(async () => {
		container.register({
			handoffsController: asValue(
				new HandoffsController({
					handoffsService: service as unknown as IHandoffsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(errorHandlerPlugin);
		await fastify.register(handoffsRoutes, { prefix: "/handoffs" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("resolver sem resposta é 400", async () => {
		const res = await fastify.inject({
			method: "PATCH",
			url: `/handoffs/${id}`,
			payload: { status: "resolved" },
		});
		expect(res.statusCode).toBe(400);
		expect(service.update).not.toHaveBeenCalled();
	});

	it("resolver com resposta devolve o handoff com a pergunta", async () => {
		service.update.mockResolvedValue(handoff);
		const res = await fastify.inject({
			method: "PATCH",
			url: `/handoffs/${id}`,
			payload: { status: "resolved", resolution: handoff.resolution },
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toMatchObject({
			status: "resolved",
			interaction: { question: "Como declaro no IR?" },
		});
	});

	it("filtra a fila por status", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
		});
		const res = await fastify.inject({ url: "/handoffs?status=pending" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			status: "pending",
			page: 1,
			limit: 20,
		});
		expect(
			(await fastify.inject({ url: "/handoffs?status=feito" })).statusCode,
		).toBe(400);
	});

	it("mascara o IP de quem perguntou na lista, no detalhe e no PATCH", async () => {
		const withIp = {
			...handoff,
			interaction: { ...handoff.interaction, clientIp: "200.1.2.3" },
		};
		service.list.mockResolvedValue({
			data: [withIp],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		service.getById.mockResolvedValue(withIp);
		service.update.mockResolvedValue(withIp);
		const responses = [
			await fastify.inject({ url: "/handoffs" }),
			await fastify.inject({ url: `/handoffs/${id}` }),
			await fastify.inject({
				method: "PATCH",
				url: `/handoffs/${id}`,
				payload: { status: "resolved", resolution: handoff.resolution },
			}),
		];
		for (const res of responses) {
			expect(res.statusCode).toBe(200);
			expect(res.body).toContain("200.1.2.x");
			expect(res.body).not.toContain("200.1.2.3");
		}
	});

	it("404 quando não existe", async () => {
		service.getById.mockRejectedValue(new NotFoundError("Handoff", id));
		const res = await fastify.inject({ url: `/handoffs/${id}` });
		expect(res.statusCode).toBe(404);
	});
});
