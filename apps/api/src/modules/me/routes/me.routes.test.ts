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
import { meRoutes } from "./index.js";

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
	const me = { exportData: vi.fn(), deleteAll: vi.fn() };

	const build = async (
		verifier = fakeVerifier as typeof fakeVerifier | null,
	) => {
		const app = Fastify();
		app.setValidatorCompiler(validatorCompiler);
		app.setSerializerCompiler(serializerCompiler);
		await app.register(errorHandlerPlugin);
		await registerFakeAuth(app, verifier);
		await app.register(meRoutes, { prefix: "/me" });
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
			] as const) {
				const res = await fastify.inject({ method, url, headers });
				expect(res.statusCode).toBe(401);
			}
		expect(conversations.list).not.toHaveBeenCalled();
		expect(me.deleteAll).not.toHaveBeenCalled();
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
		});
		const exp = await fastify.inject({ url: "/me/export", headers: USER });
		expect(exp.statusCode).toBe(200);
		expect(me.exportData).toHaveBeenCalledWith("user-1");
		// Dado do próprio titular: IP completo
		expect(exp.json().interactions[0].clientIp).toBe("200.1.2.3");
		me.deleteAll.mockResolvedValue({ interactions: 1, files: 2 });
		const del = await fastify.inject({
			method: "DELETE",
			url: "/me",
			headers: USER,
		});
		expect(del.statusCode).toBe(200);
		expect(del.json()).toEqual({ interactions: 1, files: 2 });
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
