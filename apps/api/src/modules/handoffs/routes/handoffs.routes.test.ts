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
import { ADMIN, bearer, registerFakeAuth, USER } from "@/testing/fake-auth.js";
import { handoffsRoutes } from "./index.js";

const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const now = new Date("2026-11-28T12:00:00Z");
const byKind = {
	dossie_completo: 0,
	divergencia: 0,
	alerta_arquivo: 0,
	depende_documento: 0,
	sem_regra: 0,
};
const handoff = {
	id,
	status: "resolved",
	kind: "dossie_completo",
	decision: "aprovado",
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
		await registerFakeAuth(fastify);
		await fastify.register(handoffsRoutes, { prefix: "/handoff" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("q: 1 caractere é 400; válido chega ao service sem os espaços", async () => {
		const short = await fastify.inject({ url: "/handoff?q=a" });
		expect(short.statusCode).toBe(400);
		expect(service.list).not.toHaveBeenCalled();
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
			byKind,
		});
		const ok = await fastify.inject({ url: "/handoff?q=%20resgate%20" });
		expect(ok.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith(
			expect.objectContaining({ q: "resgate" }),
		);
	});

	it("período (from/to) chega ao service com status; inválido é 400", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 1, totalPages: 0 },
			byKind,
		});
		const res = await fastify.inject({
			url: "/handoff?status=pending&limit=1&from=2026-11-01",
		});
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			status: "pending",
			page: 1,
			limit: 1,
			from: "2026-11-01",
		});
		service.list.mockClear();
		for (const q of [
			"from=2026-02-30",
			"from=2026-11-02&to=2026-11-01",
			"from=2026-01-01&to=2027-01-03",
		])
			expect((await fastify.inject({ url: `/handoff?${q}` })).statusCode).toBe(
				400,
			);
		expect(service.list).not.toHaveBeenCalled();
	});

	it("resolver sem resposta é 400", async () => {
		const res = await fastify.inject({
			method: "PATCH",
			url: `/handoff/${id}`,
			headers: ADMIN,
			payload: { status: "resolved" },
		});
		expect(res.statusCode).toBe(400);
		expect(service.update).not.toHaveBeenCalled();
	});

	it("resolver com resposta devolve o handoff com a pergunta", async () => {
		service.update.mockResolvedValue(handoff);
		const res = await fastify.inject({
			method: "PATCH",
			url: `/handoff/${id}`,
			headers: ADMIN,
			payload: { status: "resolved", resolution: handoff.resolution },
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toMatchObject({
			status: "resolved",
			interaction: { question: "Como declaro no IR?" },
		});
	});

	it("PATCH é da equipe: 401 sem token ou inválido, 403 sem a claim; admin grava como autor", async () => {
		const patch = (headers: Record<string, string>) =>
			fastify.inject({
				method: "PATCH",
				url: `/handoff/${id}`,
				headers,
				payload: { status: "resolved", resolution: "ok" },
			});
		expect((await patch({})).statusCode).toBe(401);
		expect((await patch(bearer("expirado"))).statusCode).toBe(401);
		expect((await patch(USER)).statusCode).toBe(403);
		expect(service.update).not.toHaveBeenCalled();
		service.update.mockResolvedValue({ ...handoff, resolvedBy: "admin-1" });
		const ok = await patch(ADMIN);
		expect(ok.statusCode).toBe(200);
		expect(service.update).toHaveBeenCalledWith(
			id,
			{ status: "resolved", resolution: "ok" },
			"admin-1",
		);
		// Auditoria interna: o uid do admin não sai na rota pública
		expect(ok.body).not.toContain("admin-1");
	});

	it("leitura continua pública, sem token", async () => {
		service.getById.mockResolvedValue(handoff);
		expect((await fastify.inject({ url: `/handoff/${id}` })).statusCode).toBe(
			200,
		);
	});

	it("leitura sem admin não traz o conversationId da pergunta; com admin traz", async () => {
		const conv = "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e";
		const withConv = {
			...handoff,
			interaction: { ...handoff.interaction, conversationId: conv },
		};
		service.getById.mockResolvedValue(withConv);
		service.list.mockResolvedValue({
			data: [withConv],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
			byKind,
		});
		for (const url of ["/handoff", `/handoff/${id}`]) {
			for (const headers of [{}, USER]) {
				const res = await fastify.inject({ url, headers });
				expect(res.statusCode).toBe(200);
				expect(res.body).not.toContain(conv);
			}
			expect((await fastify.inject({ url, headers: ADMIN })).body).toContain(
				conv,
			);
		}
		expect(
			(await fastify.inject({ url: `/handoff/${id}` })).json().interaction
				.conversationId,
		).toBeNull();
	});

	it("filtra a fila por status", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
			byKind,
		});
		const res = await fastify.inject({ url: "/handoff?status=pending" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			status: "pending",
			page: 1,
			limit: 20,
		});
		expect(
			(await fastify.inject({ url: "/handoff?status=feito" })).statusCode,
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
			byKind,
		});
		service.getById.mockResolvedValue(withIp);
		service.update.mockResolvedValue(withIp);
		const responses = [
			await fastify.inject({ url: "/handoff" }),
			await fastify.inject({ url: `/handoff/${id}` }),
			await fastify.inject({
				method: "PATCH",
				url: `/handoff/${id}`,
				headers: ADMIN,
				payload: { status: "resolved", resolution: handoff.resolution },
			}),
		];
		for (const res of responses) {
			expect(res.statusCode).toBe(200);
			expect(res.body).toContain("200.1.2.x");
			expect(res.body).not.toContain("200.1.2.3");
		}
	});

	it("filtra por kind e devolve kind, decision e a contagem por motivo", async () => {
		service.list.mockResolvedValue({
			data: [handoff],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
			byKind: { ...byKind, dossie_completo: 1, sem_regra: 4 },
		});
		const res = await fastify.inject({
			url: "/handoff?status=resolved&kind=dossie_completo",
		});
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			status: "resolved",
			kind: "dossie_completo",
			page: 1,
			limit: 20,
		});
		expect(res.json()).toMatchObject({
			data: [{ kind: "dossie_completo", decision: "aprovado" }],
			byKind: { dossie_completo: 1, sem_regra: 4 },
		});
		expect(
			(await fastify.inject({ url: "/handoff?kind=pronto" })).statusCode,
		).toBe(400);
	});

	it("PATCH grava a decisão com o autor; decisão inválida ou sem resolver é 400; não admin 403", async () => {
		const patch = (payload: object, headers = ADMIN) =>
			fastify.inject({
				method: "PATCH",
				url: `/handoff/${id}`,
				headers,
				payload,
			});
		for (const payload of [
			{ status: "resolved", resolution: "ok", decision: "talvez" },
			{ status: "in_progress", decision: "aprovado" },
		])
			expect((await patch(payload)).statusCode).toBe(400);
		expect(
			(
				await patch(
					{ status: "resolved", resolution: "ok", decision: "aprovado" },
					USER,
				)
			).statusCode,
		).toBe(403);
		expect(service.update).not.toHaveBeenCalled();
		service.update.mockResolvedValue(handoff);
		const ok = await patch({
			status: "resolved",
			resolution: "Aprovado.",
			decision: "aprovado",
		});
		expect(ok.statusCode).toBe(200);
		expect(service.update).toHaveBeenCalledWith(
			id,
			{ status: "resolved", resolution: "Aprovado.", decision: "aprovado" },
			"admin-1",
		);
		expect(ok.json().decision).toBe("aprovado");
	});

	it("404 quando não existe", async () => {
		service.getById.mockRejectedValue(new NotFoundError("Handoff", id));
		const res = await fastify.inject({ url: `/handoff/${id}` });
		expect(res.statusCode).toBe(404);
	});
});
