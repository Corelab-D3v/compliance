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
import { appModules } from "@/modules/index.js";
import { InteractionsController } from "@/modules/interactions/controllers/interactions.controller.js";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import { ADMIN, bearer, registerFakeAuth, USER } from "@/testing/fake-auth.js";

const KEY = "test-internal-key-0123456789abcdef";
const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
// O que o assistente manda (mesmo formato de resposta de apps/assistant + metadados)
const payload = {
	question: "Como declaro no IR?",
	referenceDate: "2026-11-28",
	action: "abster_e_encaminhar",
	answer: "A base não tem essa regra. Vou encaminhar.",
	sources: [
		{
			document: "faq-v1.md",
			version: "1.0",
			item: "4.3",
			excerpt: "Não. Se a regra...",
		},
	],
	reason: "model_abstained",
	promptVersion: "compliance-v2",
	model: "nvidia/nemotron-3-ultra-550b-a55b",
	latencyMs: 1200,
};
const row = {
	id,
	...payload,
	clientIp: null,
	conversationId: null,
	rewrittenQuestion: null,
	createdAt: new Date("2026-11-28T12:00:00Z"),
};

describe("interactions routes", () => {
	let fastify: FastifyInstance;
	const service = {
		create: vi.fn(),
		list: vi.fn(),
		getById: vi.fn(),
		stats: vi.fn(),
		metrics: vi.fn(),
	};

	beforeAll(async () => {
		container.register({
			interactionsController: asValue(
				new InteractionsController({
					interactionsService: service as unknown as IInteractionsService,
				}),
			),
			handoffsController: asValue({
				list: vi.fn(),
				getById: vi.fn(),
				update: vi.fn(),
			}),
			documentsController: asValue({
				upload: vi.fn(),
				list: vi.fn(),
				getById: vi.fn(),
				corpus: vi.fn(),
				download: vi.fn(),
				setActive: vi.fn(),
			}),
			attachmentsController: asValue({
				upload: vi.fn(),
				uploadToConversation: vi.fn(),
				endConversation: vi.fn(),
				list: vi.fn(),
				download: vi.fn(),
			}),
			evaluationsController: asValue({
				create: vi.fn(),
				list: vi.fn(),
				latest: vi.fn(),
				report: vi.fn(),
				compare: vi.fn(),
				compareOptions: vi.fn(),
			}),
			incidentsController: asValue({
				list: vi.fn(),
				getById: vi.fn(),
				update: vi.fn(),
			}),
			conversationsController: asValue({
				list: vi.fn(),
				getById: vi.fn(),
				context: vi.fn(),
				teamReplies: vi.fn(),
			}),
			meController: asValue({
				listConversations: vi.fn(),
				conversation: vi.fn(),
				teamReplies: vi.fn(),
				exportData: vi.fn(),
				remove: vi.fn(),
				memory: vi.fn(),
				setMemory: vi.fn(),
				deleteMemories: vi.fn(),
				deleteMemory: vi.fn(),
				memoryConsent: vi.fn(),
			}),
			settingsController: asValue({
				getAssistant: vi.fn(),
				updateAssistant: vi.fn(),
			}),
			faqDraftsController: asValue({
				list: vi.fn(),
				create: vi.fn(),
				update: vi.fn(),
				publish: vi.fn(),
			}),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(appModules);
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("leitura sem admin não traz conversationId (abriria a conversa no chat); com admin traz", async () => {
		const conv = "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e";
		service.list.mockResolvedValue({
			data: [{ ...row, conversationId: conv }],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		service.getById.mockResolvedValue({ ...row, conversationId: conv });
		for (const url of ["/interaction", `/interaction/${id}`]) {
			for (const headers of [{}, USER, bearer("invalido")]) {
				const res = await fastify.inject({ url, headers });
				expect(res.statusCode).toBe(200);
				expect(res.body).not.toContain(conv);
			}
			const res = await fastify.inject({ url, headers: ADMIN });
			expect(res.body).toContain(conv);
		}
		expect(
			(await fastify.inject({ url: "/interaction" })).json().data[0]
				.conversationId,
		).toBeNull();
	});

	it("POST exige a chave interna", async () => {
		for (const headers of [{}, { "x-internal-key": "errada" }]) {
			const res = await fastify.inject({
				method: "POST",
				url: "/interaction",
				payload,
				headers,
			});
			expect(res.statusCode).toBe(401);
		}
		expect(service.create).not.toHaveBeenCalled();
	});

	it("POST com a chave grava e devolve o handoff", async () => {
		service.create.mockResolvedValue({ ...row, handoffId: id });
		const res = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload,
			headers: { "x-internal-key": KEY },
		});
		expect(res.statusCode).toBe(201);
		expect(res.json()).toMatchObject({
			handoffId: id,
			createdAt: "2026-11-28T12:00:00.000Z",
		});
	});

	it("POST liga a interação ao uid do token repassado; token inválido ou userId no corpo não ligam", async () => {
		service.create.mockResolvedValue({ ...row, handoffId: null });
		const post = (headers: Record<string, string>, extra = {}) =>
			fastify.inject({
				method: "POST",
				url: "/interaction",
				payload: { ...payload, ...extra },
				headers: { "x-internal-key": KEY, ...headers },
			});
		expect((await post(USER)).statusCode).toBe(201);
		expect(service.create).toHaveBeenLastCalledWith(
			expect.any(Object),
			"user-1",
		);
		// Token inválido não derruba a gravação: segue anônima
		expect((await post(bearer("expirado"))).statusCode).toBe(201);
		expect(service.create).toHaveBeenLastCalledWith(expect.any(Object), null);
		expect((await post({}, { userId: "user-2" })).statusCode).toBe(201);
		expect(service.create).toHaveBeenLastCalledWith(
			expect.not.objectContaining({ userId: expect.anything() }),
			null,
		);
	});

	it("GET público nunca devolve o uid de quem perguntou", async () => {
		const withUser = { ...row, userId: "user-1" };
		service.list.mockResolvedValue({
			data: [withUser],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		service.getById.mockResolvedValue(withUser);
		for (const url of ["/interaction", `/interaction/${id}`]) {
			const res = await fastify.inject({ url });
			expect(res.statusCode).toBe(200);
			expect(res.body).not.toContain("user-1");
		}
	});

	it("POST aceita o id gerado pelo assistente e rejeita id inválido", async () => {
		service.create.mockResolvedValue({ ...row, handoffId: id });
		const ok = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, id },
			headers: { "x-internal-key": KEY },
		});
		expect(ok.statusCode).toBe(201);
		expect(service.create).toHaveBeenCalledWith(
			expect.objectContaining({ id }),

			null,
		);
		const bad = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, id: "abc" },
			headers: { "x-internal-key": KEY },
		});
		expect(bad.statusCode).toBe(400);
	});

	it("POST aceita a conversa social (conversar) do assistente", async () => {
		service.create.mockResolvedValue({ ...row, handoffId: null });
		const res = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, action: "conversar", reason: "conversa" },
			headers: { "x-internal-key": KEY },
		});
		expect(res.statusCode).toBe(201);
		expect(service.create).toHaveBeenLastCalledWith(
			expect.objectContaining({ action: "conversar", reason: "conversa" }),
			null,
		);
	});

	it("POST rejeita ação fora do vocabulário do assistente", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, action: "talvez" },
			headers: { "x-internal-key": KEY },
		});
		expect(res.statusCode).toBe(400);
	});

	it("POST aceita clientIp e rejeita IP inválido", async () => {
		service.create.mockResolvedValue({
			...row,
			clientIp: "200.1.2.3",
			handoffId: id,
		});
		const ok = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, clientIp: "200.1.2.3" },
			headers: { "x-internal-key": KEY },
		});
		expect(ok.statusCode).toBe(201);
		expect(service.create).toHaveBeenCalledWith(
			expect.objectContaining({ clientIp: "200.1.2.3" }),

			null,
		);
		const bad = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, clientIp: "abc" },
			headers: { "x-internal-key": KEY },
		});
		expect(bad.statusCode).toBe(400);
	});

	it("POST aceita conversationId e rewrittenQuestion", async () => {
		const rewrittenQuestion =
			"Posso pedir resgate antes de 30 dias em previdência?";
		service.create.mockResolvedValue({
			...row,
			clientIp: "200.1.2.3",
			conversationId: id,
			rewrittenQuestion,
			handoffId: null,
		});
		const ok = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: { ...payload, conversationId: id, rewrittenQuestion },
			headers: { "x-internal-key": KEY },
		});
		expect(ok.statusCode).toBe(201);
		expect(service.create).toHaveBeenCalledWith(
			expect.objectContaining({ conversationId: id, rewrittenQuestion }),

			null,
		);
		expect(ok.json()).toMatchObject({
			conversationId: id,
			rewrittenQuestion,
			clientIp: "200.1.2.x",
		});
		expect(ok.body).not.toContain("200.1.2.3");
		for (const extra of [
			{ conversationId: "abc" },
			{ rewrittenQuestion: "" },
			{ rewrittenQuestion: "a".repeat(1001) },
		]) {
			const bad = await fastify.inject({
				method: "POST",
				url: "/interaction",
				payload: { ...payload, ...extra },
				headers: { "x-internal-key": KEY },
			});
			expect(bad.statusCode).toBe(400);
		}
	});

	it("POST grava a mensagem citada; o GET público não a devolve", async () => {
		const replyTo = "6e1d8f2a-4c1b-4d58-8a62-1a2b3c4d5e6f";
		const saved = {
			...row,
			replyToInteractionId: replyTo,
			replyToKind: "lina",
		};
		service.create.mockResolvedValue({ ...saved, handoffId: null });
		const ok = await fastify.inject({
			method: "POST",
			url: "/interaction",
			payload: {
				...payload,
				conversationId: id,
				replyToInteractionId: replyTo,
				replyToKind: "lina",
			},
			headers: { "x-internal-key": KEY },
		});
		expect(ok.statusCode).toBe(201);
		expect(service.create).toHaveBeenCalledWith(
			expect.objectContaining({
				replyToInteractionId: replyTo,
				replyToKind: "lina",
			}),
			null,
		);
		for (const extra of [
			{ replyToInteractionId: "abc" },
			{ replyToKind: "outro" },
		]) {
			const bad = await fastify.inject({
				method: "POST",
				url: "/interaction",
				payload: { ...payload, ...extra },
				headers: { "x-internal-key": KEY },
			});
			expect(bad.statusCode).toBe(400);
		}
		service.getById.mockResolvedValue(saved);
		service.list.mockResolvedValue({
			data: [saved],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		for (const url of ["/interaction", `/interaction/${id}`]) {
			const res = await fastify.inject({ url });
			expect(res.statusCode).toBe(200);
			expect(res.body).not.toContain(replyTo);
			expect(res.body).not.toContain("replyTo");
		}
	});

	it("GET mascara o IP de quem perguntou", async () => {
		const withIp = {
			...row,
			clientIp: "200.1.2.3",
			conversationId: id,
			rewrittenQuestion: null,
		};
		service.list.mockResolvedValue({
			data: [withIp],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		service.getById.mockResolvedValue(withIp);
		const list = await fastify.inject({ url: "/interaction" });
		expect(list.statusCode).toBe(200);
		expect(list.json().data[0]).toMatchObject({
			clientIp: "200.1.2.x",
			// Sem admin a conversa não vem (ver o teste de conversationId)
			conversationId: null,
			rewrittenQuestion: null,
		});
		expect(list.body).not.toContain("200.1.2.3");
		const one = await fastify.inject({ url: `/interaction/${id}` });
		expect(one.statusCode).toBe(200);
		expect(one.json().clientIp).toBe("200.1.2.x");
		expect(one.body).not.toContain("200.1.2.3");
	});

	it("GET lista com filtro e paginação convertidos da query", async () => {
		service.list.mockResolvedValue({
			data: [row],
			meta: { total: 1, page: 2, limit: 5, totalPages: 1 },
		});
		const res = await fastify.inject({
			url: "/interaction?action=responder&page=2&limit=5",
		});
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			action: "responder",
			page: 2,
			limit: 5,
		});
	});

	it("GET lista aceita dia único com action; período inválido é 400", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
		});
		const res = await fastify.inject({
			url: "/interaction?action=abster_e_encaminhar&from=2026-11-28&to=2026-11-28",
		});
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			action: "abster_e_encaminhar",
			page: 1,
			limit: 20,
			from: "2026-11-28",
			to: "2026-11-28",
		});
		service.list.mockClear();
		for (const q of [
			"from=2026-02-30",
			"from=2026-11-02&to=2026-11-01",
			"from=2026-01-01&to=2027-01-03",
		])
			expect(
				(await fastify.inject({ url: `/interaction?${q}` })).statusCode,
			).toBe(400);
		expect(service.list).not.toHaveBeenCalled();
	});

	it("GET /interaction/stats repassa o período", async () => {
		service.stats.mockResolvedValue({
			total: 0,
			byAction: {
				responder: 0,
				abster_e_encaminhar: 0,
				manter_fontes: 0,
				conversar: 0,
			},
			abstentionRate: null,
			handoffs: { pending: 0, in_progress: 0, resolved: 0 },
		});
		const res = await fastify.inject({
			url: "/interaction/stats?from=2026-11-01&to=2026-11-30",
		});
		expect(res.statusCode).toBe(200);
		expect(service.stats).toHaveBeenCalledWith({
			from: "2026-11-01",
			to: "2026-11-30",
		});
		expect(service.getById).not.toHaveBeenCalled();
		const bad = await fastify.inject({
			url: "/interaction/stats?from=01/11/2026",
		});
		expect(bad.statusCode).toBe(400);
	});

	it("GET /interaction/metrics valida o período e responde só agregados", async () => {
		const zeros = {
			total: 0,
			responder: 0,
			abster_e_encaminhar: 0,
			manter_fontes: 0,
			conversar: 0,
		};
		service.metrics.mockResolvedValue({
			from: "2026-11-02",
			to: "2026-11-08",
			bucket: "week",
			totals: {
				...zeros,
				abstentionRate: null,
				latency: { p50: null, p90: null },
			},
			series: [{ start: "2026-11-02", ...zeros, latencyP50: null }],
			models: [],
			topHandoffs: [],
		});
		const res = await fastify.inject({
			url: "/interaction/metrics?from=2026-11-02&to=2026-11-08&bucket=week",
		});
		expect(res.statusCode).toBe(200);
		expect(service.metrics).toHaveBeenCalledWith({
			from: "2026-11-02",
			to: "2026-11-08",
			bucket: "week",
		});
		expect(service.getById).not.toHaveBeenCalled();
		for (const q of [
			"from=2026-11-09&to=2026-11-08",
			"from=2025-01-01&to=2026-11-08",
			"bucket=month",
		]) {
			const bad = await fastify.inject({ url: `/interaction/metrics?${q}` });
			expect(bad.statusCode).toBe(400);
		}
		expect(service.metrics).toHaveBeenCalledTimes(1);
	});

	it("documenta as rotas no OpenAPI", () => {
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(Object.keys(spec.paths)).toEqual(
			expect.arrayContaining([
				"/interaction",
				"/interaction/stats",
				"/interaction/metrics",
				"/interaction/{id}",
				"/handoff",
				"/handoff/{id}",
				"/handoff/{id}/attachment",
				"/attachment/{id}/download",
				"/document",
				"/document/corpus",
				"/document/{id}",
				"/document/{id}/download",
				"/evaluation",
				"/evaluation/latest",
				"/evaluation/{id}/report",
				"/incident",
				"/incident/{id}",
				"/conversation",
				"/conversation/{id}",
				"/conversation/{id}/context",
			]),
		);
	});

	it("nenhum path do OpenAPI termina com barra", () => {
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(
			Object.keys(spec.paths).filter((p) => p !== "/" && p.endsWith("/")),
		).toEqual([]);
	});

	it("a lista não responde com barra no final", async () => {
		// Sem a rota "/interaction/", o pedido cai em /:id com id vazio, que não é UUID
		const res = await fastify.inject({ url: "/interaction/" });
		expect(res.statusCode).toBe(400);
		expect(service.list).not.toHaveBeenCalled();
	});
});
