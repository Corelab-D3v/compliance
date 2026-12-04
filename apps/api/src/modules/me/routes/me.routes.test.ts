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
import type { IConversationsService } from "@/modules/conversations/interfaces/conversations.service.interface.js";
import { MeController } from "@/modules/me/controllers/me.controller.js";
import type { IMeService } from "@/modules/me/interfaces/me.service.interface.js";
import {
	bearer,
	fakeVerifier,
	registerFakeAuth,
	USER,
} from "@/testing/fake-auth.js";
import { memoryConsentRoutes, meRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";

const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const at = new Date("2026-11-28T12:00:00Z");
const turn = {
	id,
	question: "Posso resgatar antes?",
	referenceDate: "2026-11-28",
	action: "responder",
	answer: "Não.",
	sources: [],
	reason: "answered",
	promptVersion: "compliance-v5",
	model: null,
	latencyMs: 1,
	clientIp: "200.1.2.3",
	conversationId: id,
	rewrittenQuestion: null,
	replyToInteractionId: null,
	replyToKind: null,
	userId: "user-1",
	createdAt: at,
};

describe("me routes", () => {
	let fastify: FastifyInstance;
	const conversations = {
		list: vi.fn(),
		getById: vi.fn(),
		context: vi.fn(),
		teamReplies: vi.fn(),
	};
	const me = {
		exportData: vi.fn(),
		deleteAll: vi.fn(),
		memory: vi.fn(),
		setMemory: vi.fn(),
		deleteMemories: vi.fn(),
		deleteMemory: vi.fn(),
		memoryConsent: vi.fn(),
	};

	const build = async (
		verifier = fakeVerifier as typeof fakeVerifier | null,
	) => {
		const app = Fastify();
		app.setValidatorCompiler(validatorCompiler);
		app.setSerializerCompiler(serializerCompiler);
		await app.register(errorHandlerPlugin);
		await registerFakeAuth(app, verifier);
		await app.register(meRoutes, { prefix: "/me" });
		await app.register(memoryConsentRoutes, { prefix: "/memory-consent" });
		await app.ready();
		return app;
	};

	beforeAll(async () => {
		container.register({
			meController: asValue(
				new MeController({
					conversationsService:
						conversations as unknown as IConversationsService,
					meService: me as unknown as IMeService,
				}),
			),
		});
		fastify = await build();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("todas exigem login: 401 sem token ou com token inválido", async () => {
		for (const headers of [{}, bearer("expirado")])
			for (const [method, url] of [
				["GET", "/me/conversation"],
				["GET", `/me/conversation/${id}`],
				["GET", "/me/export"],
				["DELETE", "/me"],
				["GET", "/me/memory"],
				["PUT", "/me/memory"],
				["DELETE", "/me/memory"],
				["DELETE", `/me/memory/${id}`],
			] as const) {
				const res = await fastify.inject({
					method,
					url,
					headers,
					...(method === "PUT" && { payload: { enabled: true } }),
				});
				expect(res.statusCode).toBe(401);
			}
		expect(conversations.list).not.toHaveBeenCalled();
		expect(me.deleteAll).not.toHaveBeenCalled();
		expect(me.memory).not.toHaveBeenCalled();
		expect(me.setMemory).not.toHaveBeenCalled();
		expect(me.deleteMemories).not.toHaveBeenCalled();
		expect(me.deleteMemory).not.toHaveBeenCalled();
	});

	it("memória: tudo pelo uid do token, nunca por parâmetro", async () => {
		const item = {
			id,
			text: "Você perguntou: sou conservador; a Lina respondeu: ...",
			createdAt: at,
			conversationId: id,
		};
		me.memory.mockResolvedValue({ enabled: true, items: [item] });
		const list = await fastify.inject({
			url: "/me/memory?uid=user-2",
			headers: USER,
		});
		expect(list.statusCode).toBe(200);
		expect(list.json().items[0].text).toBe(item.text);
		expect(me.memory).toHaveBeenCalledWith("user-1");

		me.setMemory.mockResolvedValue({ enabled: false });
		const off = await fastify.inject({
			method: "PUT",
			url: "/me/memory",
			headers: USER,
			payload: { enabled: false },
		});
		expect(off.json()).toEqual({ enabled: false });
		expect(me.setMemory).toHaveBeenCalledWith("user-1", false);
		expect(
			(
				await fastify.inject({
					method: "PUT",
					url: "/me/memory",
					headers: USER,
					payload: { enabled: "sim" },
				})
			).statusCode,
		).toBe(400);

		me.deleteMemories.mockResolvedValue({ deleted: 3 });
		me.deleteMemory.mockResolvedValue({ deleted: 1 });
		await fastify.inject({
			method: "DELETE",
			url: "/me/memory",
			headers: bearer("user2-token"),
		});
		expect(me.deleteMemories).toHaveBeenCalledWith("user-2");
		const one = await fastify.inject({
			method: "DELETE",
			url: `/me/memory/${id}`,
			headers: USER,
		});
		expect(one.json()).toEqual({ deleted: 1 });
		expect(me.deleteMemory).toHaveBeenCalledWith("user-1", id);
	});

	it("consentimento para o assistente só com a chave interna", async () => {
		me.memoryConsent.mockResolvedValue({ enabled: true });
		for (const headers of [{}, { "x-internal-key": "errada" }, USER]) {
			const res = await fastify.inject({
				url: "/memory-consent/user-1",
				headers,
			});
			expect(res.statusCode).toBe(401);
		}
		expect(me.memoryConsent).not.toHaveBeenCalled();
		const ok = await fastify.inject({
			url: "/memory-consent/user-1",
			headers: { "x-internal-key": KEY },
		});
		expect(ok.json()).toEqual({ enabled: true });
		expect(me.memoryConsent).toHaveBeenCalledWith("user-1");
	});

	it("cada pessoa só lê as próprias conversas (uid do token, nunca de parâmetro)", async () => {
		conversations.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
		});
		await fastify.inject({
			url: "/me/conversation?userId=user-2",
			headers: USER,
		});
		expect(conversations.list).toHaveBeenLastCalledWith(
			{ page: 1, limit: 20 },
			"user-1",
		);
		await fastify.inject({
			url: "/me/conversation",
			headers: bearer("user2-token"),
		});
		expect(conversations.list).toHaveBeenLastCalledWith(
			{ page: 1, limit: 20 },
			"user-2",
		);
	});

	it("detalhe filtra pelo uid e mascara o IP; conversa de outra pessoa é 404", async () => {
		conversations.getById.mockResolvedValue({
			id,
			startedAt: at,
			lastAt: at,
			turns: [turn, { ...turn, replyToInteractionId: id, replyToKind: "lina" }],
			teamReplies: [],
		});
		const res = await fastify.inject({
			url: `/me/conversation/${id}`,
			headers: USER,
		});
		expect(res.statusCode).toBe(200);
		expect(conversations.getById).toHaveBeenCalledWith(id, "user-1");
		// A citação reaparece ao reabrir a conversa em outro aparelho
		expect(res.json().turns[1]).toMatchObject({
			replyToInteractionId: id,
			replyToKind: "lina",
		});
		expect(res.body).toContain("200.1.2.x");
		expect(res.body).not.toContain("user-1");
		conversations.getById.mockRejectedValue(
			new NotFoundError("Conversation", id),
		);
		const other = await fastify.inject({
			url: `/me/conversation/${id}`,
			headers: bearer("user2-token"),
		});
		expect(other.statusCode).toBe(404);
	});

	it("respostas da equipe só das minhas trocas, com since", async () => {
		conversations.teamReplies.mockResolvedValue({
			checkedAt: at,
			waiting: 0,
			data: [],
		});
		const since = "2026-11-28T12:00:00.000Z";
		const res = await fastify.inject({
			url: `/me/conversation/${id}/team-reply?since=${since}`,
			headers: USER,
		});
		expect(res.statusCode).toBe(200);
		expect(conversations.teamReplies).toHaveBeenCalledWith(
			id,
			new Date(since),
			"user-1",
		);
		expect(
			(await fastify.inject({ url: `/me/conversation/${id}/team-reply` }))
				.statusCode,
		).toBe(401);
	});

	it("export e exclusão usam o uid do token", async () => {
		me.exportData.mockResolvedValue({
			uid: "user-1",
			exportedAt: at,
			interactions: [turn],
			handoffs: [],
			files: [],
			memoryEnabled: false,
			memories: [],
		});
		const exp = await fastify.inject({ url: "/me/export", headers: USER });
		expect(exp.statusCode).toBe(200);
		expect(me.exportData).toHaveBeenCalledWith("user-1");
		// Dado do próprio titular: IP completo
		expect(exp.json().interactions[0].clientIp).toBe("200.1.2.3");
		me.deleteAll.mockResolvedValue({ interactions: 1, files: 2, memories: 4 });
		const del = await fastify.inject({
			method: "DELETE",
			url: "/me",
			headers: USER,
		});
		expect(del.statusCode).toBe(200);
		expect(del.json()).toEqual({ interactions: 1, files: 2, memories: 4 });
		expect(me.deleteAll).toHaveBeenCalledWith("user-1");
	});

	it("login desligado: 503, nunca libera", async () => {
		const off = await build(null);
		const res = await off.inject({ url: "/me/export", headers: USER });
		expect(res.statusCode).toBe(503);
		expect(me.exportData).not.toHaveBeenCalled();
		await off.close();
	});
});
