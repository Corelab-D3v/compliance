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
import { ConversationsController } from "@/modules/conversations/controllers/conversations.controller.js";
import type { IConversationsService } from "@/modules/conversations/interfaces/conversations.service.interface.js";
import { ADMIN, registerFakeAuth, USER } from "@/testing/fake-auth.js";
import { conversationsRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";
const AUTH = { "x-internal-key": KEY };
const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const at = new Date("2026-11-28T12:00:00Z");
const turn = {
	id: "5d0c7f1e-3b0a-4c47-9a51-0f1b2c3d4e5f",
	question: "Posso resgatar antes de 30 dias?",
	referenceDate: "2026-11-28",
	action: "responder",
	answer: "Não.",
	sources: [],
	reason: "answered",
	promptVersion: "compliance-v4",
	model: null,
	latencyMs: 900,
	clientIp: "200.1.2.3",
	conversationId: id,
	rewrittenQuestion: null,
	replyToInteractionId: null,
	replyToKind: null,
	createdAt: at,
};

const reply = {
	type: "equipe",
	interactionId: turn.id,
	status: "respondida",
	text: "Sim, com a carência de 60 dias.",
	decision: "aprovado",
	resolvedAt: new Date("2026-11-28T13:00:00Z"),
	updatedAt: new Date("2026-11-28T13:00:00Z"),
	resolvedBy: "admin-uid",
};

describe("conversations routes", () => {
	let fastify: FastifyInstance;
	const service = {
		list: vi.fn(),
		getById: vi.fn(),
		context: vi.fn(),
		teamReplies: vi.fn(),
	};

	beforeAll(async () => {
		container.register({
			conversationsController: asValue(
				new ConversationsController({
					conversationsService: service as unknown as IConversationsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(conversationsRoutes, { prefix: "/conversation" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("context exige a chave interna", async () => {
		for (const headers of [{}, { "x-internal-key": "errada" }]) {
			const res = await fastify.inject({
				url: `/conversation/${id}/context`,
				headers,
			});
			expect(res.statusCode).toBe(401);
		}
		expect(service.context).not.toHaveBeenCalled();
	});

	it("context sem trocas devolve turns vazio", async () => {
		service.context.mockResolvedValue({ turns: [], files: [] });
		const res = await fastify.inject({
			url: `/conversation/${id}/context?clientIp=200.1.2.3`,
			headers: { "x-internal-key": KEY },
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({ turns: [], files: [] });
		expect(service.context).toHaveBeenCalledWith(id, "200.1.2.3", undefined);
	});

	it("context sem clientIp devolve turns vazio (não 400); IP inválido é 400", async () => {
		service.context.mockResolvedValue({ turns: [], files: [] });
		const res = await fastify.inject({
			url: `/conversation/${id}/context`,
			headers: { "x-internal-key": KEY },
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({ turns: [], files: [] });
		expect(service.context).toHaveBeenCalledWith(id, undefined, undefined);
		const bad = await fastify.inject({
			url: `/conversation/${id}/context?clientIp=nao-e-ip`,
			headers: { "x-internal-key": KEY },
		});
		expect(bad.statusCode).toBe(400);
	});

	it("context devolve só pergunta, resposta e ação (sem IP nem fontes)", async () => {
		service.context.mockResolvedValue({
			turns: [{ ...turn, question: "q", answer: "a" }],
			files: [
				{
					filename: "ficha.pdf",
					status: "lido",
					data: {
						tipoDocumento: "ficha_cadastral",
						campos: { nome: "Rafael" },
						legivel: true,
						alertas: [],
					},
					// Nada além do contrato sai (o IP fica)
					uploadedIp: "200.1.2.3",
				},
			],
		});
		const res = await fastify.inject({
			url: `/conversation/${id}/context`,
			headers: { "x-internal-key": KEY },
		});
		expect(res.json()).toEqual({
			turns: [{ question: "q", answer: "a", action: "responder" }],
			files: [
				{
					filename: "ficha.pdf",
					status: "lido",
					data: {
						tipoDocumento: "ficha_cadastral",
						campos: { nome: "Rafael" },
						legivel: true,
						alertas: [],
					},
				},
			],
		});
	});

	it("context repassa o replyTo e devolve a troca citada em quoted; replyTo inválido é 400", async () => {
		const quoted = {
			question: "Qual o prazo?",
			answer: "30 dias.",
			action: "responder",
		};
		service.context.mockResolvedValue({
			turns: [],
			quoted: { ...quoted, clientIp: "200.1.2.3" },
			files: [],
		});
		const res = await fastify.inject({
			url: `/conversation/${id}/context?clientIp=200.1.2.3&replyTo=${turn.id}`,
			headers: AUTH,
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({ turns: [], quoted, files: [] });
		expect(service.context).toHaveBeenCalledWith(id, "200.1.2.3", turn.id);
		const bad = await fastify.inject({
			url: `/conversation/${id}/context?clientIp=200.1.2.3&replyTo=abc`,
			headers: AUTH,
		});
		expect(bad.statusCode).toBe(400);
	});

	it("detalhe devolve a mensagem citada em cada troca, para a citação reaparecer", async () => {
		service.getById.mockResolvedValue({
			id,
			startedAt: at,
			lastAt: at,
			turns: [
				{ ...turn, replyToInteractionId: null, replyToKind: null },
				{
					...turn,
					id: "6e1d8f2a-4c1b-4d58-8a62-1a2b3c4d5e6f",
					replyToInteractionId: turn.id,
					replyToKind: "equipe",
				},
			],
			teamReplies: [],
		});
		const res = await fastify.inject({
			url: `/conversation/${id}`,
			headers: AUTH,
		});
		expect(res.statusCode).toBe(200);
		expect(
			res
				.json()
				.turns.map((t: Record<string, unknown>) => [
					t.replyToInteractionId,
					t.replyToKind,
				]),
		).toEqual([
			[null, null],
			[turn.id, "equipe"],
		]);
	});

	it("listagem e detalhe exigem a chave interna: sem ela ou errada é 401 e nada é lido", async () => {
		for (const url of ["/conversation", `/conversation/${id}`])
			for (const headers of [{}, { "x-internal-key": "errada" }]) {
				const res = await fastify.inject({ url, headers });
				expect(res.statusCode).toBe(401);
			}
		expect(service.list).not.toHaveBeenCalled();
		expect(service.getById).not.toHaveBeenCalled();
	});

	it("lista de todas as conversas é só da equipe: chave sem token é 401, sem admin é 403", async () => {
		const list = (headers: Record<string, string>) =>
			fastify.inject({ url: "/conversation", headers });
		expect((await list(AUTH)).statusCode).toBe(401);
		expect(
			(await list({ ...AUTH, authorization: "Bearer x" })).statusCode,
		).toBe(401);
		expect((await list({ ...AUTH, ...USER })).statusCode).toBe(403);
		// Admin sem a chave também não passa
		expect((await list(ADMIN)).statusCode).toBe(401);
		expect(service.list).not.toHaveBeenCalled();
	});

	it("detalhe, contexto e team-reply seguem só com a chave, sem login (assistente e chat)", async () => {
		service.getById.mockResolvedValue({
			id,
			startedAt: at,
			lastAt: at,
			turns: [turn],
			teamReplies: [],
		});
		service.context.mockResolvedValue({ turns: [], files: [] });
		service.teamReplies.mockResolvedValue({
			checkedAt: at,
			waiting: 0,
			data: [],
		});
		for (const url of [
			`/conversation/${id}`,
			`/conversation/${id}/context?clientIp=200.1.2.3`,
			`/conversation/${id}/team-reply`,
		])
			expect((await fastify.inject({ url, headers: AUTH })).statusCode).toBe(
				200,
			);
	});

	it("GET /conversation/:id inexistente é 404", async () => {
		service.getById.mockRejectedValue(new NotFoundError("Conversation", id));
		const res = await fastify.inject({
			url: `/conversation/${id}`,
			headers: AUTH,
		});
		expect(res.statusCode).toBe(404);
		expect(res.json().error).toBe("NOT_FOUND");
		expect(
			(await fastify.inject({ url: "/conversation/abc", headers: AUTH }))
				.statusCode,
		).toBe(400);
	});

	it("detalhe traz as trocas com o IP mascarado", async () => {
		service.getById.mockResolvedValue({
			id,
			startedAt: at,
			lastAt: at,
			turns: [turn],
			teamReplies: [reply],
		});
		const res = await fastify.inject({
			url: `/conversation/${id}`,
			headers: AUTH,
		});
		expect(res.statusCode).toBe(200);
		expect(res.json().turns[0].clientIp).toBe("200.1.2.x");
		expect(res.body).not.toContain("200.1.2.3");
		expect(res.json().teamReplies).toEqual([
			{
				type: "equipe",
				interactionId: turn.id,
				status: "respondida",
				text: "Sim, com a carência de 60 dias.",
				decision: "aprovado",
				resolvedAt: "2026-11-28T13:00:00.000Z",
				updatedAt: "2026-11-28T13:00:00.000Z",
			},
		]);
		// Campos internos que vazassem do service ficam fora da resposta
		expect(res.body).not.toContain("admin-uid");
	});

	it("team-reply exige a chave, valida o since e repassa como Date", async () => {
		const url = `/conversation/${id}/team-reply`;
		expect((await fastify.inject({ url })).statusCode).toBe(401);
		expect(
			(await fastify.inject({ url: `${url}?since=ontem`, headers: AUTH }))
				.statusCode,
		).toBe(400);
		expect(service.teamReplies).not.toHaveBeenCalled();

		service.teamReplies.mockResolvedValue({
			checkedAt: at,
			waiting: 1,
			data: [
				{
					...reply,
					status: "aguardando_equipe",
					text: null,
					decision: null,
					resolvedAt: null,
				},
			],
		});
		const since = "2026-11-28T12:00:00.000Z";
		const res = await fastify.inject({
			url: `${url}?since=${since}`,
			headers: AUTH,
		});
		expect(res.statusCode).toBe(200);
		expect(service.teamReplies).toHaveBeenCalledWith(id, new Date(since));
		expect(res.json()).toMatchObject({
			checkedAt: "2026-11-28T12:00:00.000Z",
			waiting: 1,
			data: [{ type: "equipe", status: "aguardando_equipe", text: null }],
		});
	});

	it("lista mascara o IP", async () => {
		service.list.mockResolvedValue({
			data: [
				{
					id,
					startedAt: at,
					lastAt: at,
					turns: 2,
					firstQuestion: "Posso resgatar?",
					clientIp: "200.1.2.3",
				},
			],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		const res = await fastify.inject({
			url: "/conversation?page=1&limit=20",
			headers: { ...AUTH, ...ADMIN },
		});
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({ page: 1, limit: 20 });
		expect(res.json().data[0]).toMatchObject({
			turns: 2,
			clientIp: "200.1.2.x",
		});
		expect(res.body).not.toContain("200.1.2.3");
	});

	it("documenta as rotas no OpenAPI", () => {
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(Object.keys(spec.paths)).toEqual(
			expect.arrayContaining([
				"/conversation",
				"/conversation/{id}",
				"/conversation/{id}/context",
				"/conversation/{id}/team-reply",
			]),
		);
	});
});
