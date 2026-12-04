import path from "node:path";
import rateLimit from "@fastify/rate-limit";
import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { container } from "@/core/di/container.js";
import type { IMemoryConsent } from "@/infra/api/memory-consent.js";
import { loadCorpus } from "@/infra/corpus/parse.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { MemoryController } from "@/modules/memory/controllers/memory.controller.js";
import { InMemoryMemoryRepository } from "@/modules/memory/repositories/memory.memory-repository.js";
import { MemoryService } from "@/modules/memory/services/memory.service.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { questionsRoutes } from "@/modules/questions/routes/index.js";
import { CachedQuestionsService } from "@/modules/questions/services/cached-questions.service.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { bearer, registerFakeAuth } from "@/testing/fake-auth.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { memoryRoutes } from "./index.js";

const KEY = { "x-internal-key": "test-internal-key-0123456789abcdef" };
const CONV_A = "11111111-1111-4111-8111-111111111111";
const CONV_B = "22222222-2222-4222-8222-222222222222";
const CONV_C = "33333333-3333-4333-8333-333333333333";
const STATEMENT =
	"sou conservador e vou aportar US$ 20 mil, meu CPF é 123.456.789-09";
const RELATED = "sendo conservador, posso aportar US$ 20 mil em cotas?";

// Fluxo real (controller, service com cache, rotas) com IA, Qdrant e API falsos
describe("memória do cliente: gravar, lembrar, isolar e apagar", () => {
	let fastify: FastifyInstance;
	const repo = new InMemoryMemoryRepository();
	const consented = new Set(["user-1", "user-2"]);
	const consent: IMemoryConsent = {
		enabled: vi.fn(async (uid: string) => consented.has(uid)),
		forget: vi.fn(),
	};
	const recorder = { record: vi.fn(async () => {}) };
	const chat = fakeChat(() => ({
		acao: "responder",
		resposta: "A aplicação mínima é de US$ 10 mil.",
		citacoes: ["S1"],
	}));
	const lastCall = () => chat.calls[chat.calls.length - 1];
	const ask = (
		question: string,
		o: { token?: string; conversationId?: string; ip?: string } = {},
	) =>
		fastify.inject({
			method: "POST",
			url: "/question",
			headers: o.token ? bearer(o.token) : {},
			remoteAddress: o.ip ?? "10.9.0.1",
			payload: {
				question,
				referenceDate: "2026-10-28",
				...(o.conversationId && { conversationId: o.conversationId }),
			},
		});

	beforeAll(async () => {
		const corpus = await loadCorpus(path.resolve("corpus"));
		const questionsService = new CachedQuestionsService({
			uncachedQuestionsService: new QuestionsService({
				embedder: fakeEmbedder,
				chat,
				chunksRepository: new MemoryChunksRepository(),
				topK: 4,
				collectionBase: "corpus",
				logger: silentLog,
			}),
		});
		await questionsService.reindex(corpus);
		const memoryService = new MemoryService({
			embedder: fakeEmbedder,
			memoryRepository: repo,
			memoryConsent: consent,
			memoryMinScore: 0.2,
			logger: silentLog,
		});
		container.register({
			questionsController: asValue(
				new QuestionsController({
					questionsService,
					interactionsRecorder: recorder,
					conversationContext: { recent: async () => ({ turns: [] }) },
					memoryService,
				}),
			),
			memoryController: asValue(new MemoryController({ memoryService })),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" });
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(questionsRoutes, { prefix: "/question" });
		await fastify.register(memoryRoutes, { prefix: "/memory" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());

	it("grava a troca de quem consentiu, mascarada, depois do registro", async () => {
		const res = await ask(STATEMENT, {
			token: "user-token",
			conversationId: CONV_A,
		});
		expect(res.statusCode).toBe(200);
		await vi.waitFor(() => expect(repo.points).toHaveLength(1));
		const [p] = repo.points;
		expect(p.uid).toBe("user-1");
		expect(p.memory).toMatchObject({
			id: res.json().interactionId,
			conversationId: CONV_A,
		});
		expect(p.memory.text).toMatch(/^Você perguntou: sou conservador/);
		expect(p.memory.text).toContain("[CPF]");
		expect(p.memory.text).not.toContain("123.456");
		expect(p.memory.text).toContain("a Lina respondeu: A aplicação mínima");
		// A gravação confere o consentimento na hora, sem cache
		expect(consent.enabled).toHaveBeenCalledWith("user-1", { fresh: true });
	});

	it("noutra conversa a Lina recebe a memória como DADO; a resposta só cita trechos", async () => {
		const res = await ask(RELATED, {
			token: "user-token",
			conversationId: CONV_B,
		});
		expect(res.statusCode).toBe(200);
		const message = lastCall();
		expect(message).toMatch(
			/<memoria_do_cliente>\n<lembranca data="\d{2}\/\d{2}\/\d{4}">Você perguntou: sou conservador/,
		);
		const body = res.json();
		expect(body.sources.length).toBeGreaterThan(0);
		for (const s of body.sources)
			expect(s.excerpt).not.toContain("Você perguntou");
	});

	it("na mesma conversa a memória dela não volta (o histórico já cobre)", async () => {
		await ask(RELATED, { token: "user-token", conversationId: CONV_A });
		// A troca da CONV_B pode voltar; a da própria CONV_A, não
		expect(lastCall()).not.toContain("Você perguntou: sou conservador e vou");
	});

	it("outra pessoa (mesmo com memória ligada) nunca recebe a memória de outra", async () => {
		await ask(RELATED, { token: "user2-token", conversationId: CONV_C });
		expect(lastCall()).not.toContain("<memoria_do_cliente>");
		expect(lastCall()).not.toContain("conservador e vou aportar");
	});

	it("resposta com memória não entra no cache: anônimo com a mesma pergunta não a vê", async () => {
		const before = chat.calls.length;
		await ask(RELATED, { token: "user-token", conversationId: CONV_C });
		expect(lastCall()).toContain("<memoria_do_cliente>");
		await ask(RELATED, { ip: "10.9.0.77" });
		expect(chat.calls.length).toBe(before + 2);
		expect(lastCall()).not.toContain("<memoria_do_cliente>");
	});

	it("sem consentimento nada é lido nem gravado; conversa social também não", async () => {
		await ask(STATEMENT, { token: "user3-token", conversationId: CONV_B });
		expect(lastCall()).not.toContain("<memoria_do_cliente>");
		const before = repo.points.length;
		await ask("oi", { token: "user-token", conversationId: CONV_B });
		await new Promise((r) => setTimeout(r, 20));
		expect(repo.points.filter((p) => p.uid === "user-3")).toHaveLength(0);
		expect(repo.points.length).toBe(before);
	});

	it("cumprimenta pelo primeiro nome só na resposta, sem gravar o nome", async () => {
		recorder.record.mockClear();
		const res = await ask("oi", { token: "user3-token" });
		expect(res.json().answer).toMatch(/^(Oi|Olá), Ana!/);
		expect(JSON.stringify(recorder.record.mock.calls)).not.toContain("Ana");
		const anon = await ask("oi", { ip: "10.9.0.78" });
		expect(anon.json().answer).toMatch(/^(Oi|Olá)!/);
	});

	it("rotas internas: chave obrigatória, apagar uma só com o uid dono, apagar tudo", async () => {
		expect((await fastify.inject({ url: "/memory/user-1" })).statusCode).toBe(
			401,
		);
		const list = await fastify.inject({ url: "/memory/user-1", headers: KEY });
		const items = list.json().data as { id: string }[];
		expect(items.length).toBeGreaterThan(0);
		expect(list.body).not.toContain('"uid"');
		const other = await fastify.inject({
			method: "DELETE",
			url: `/memory/user-2/${items[0].id}`,
			headers: KEY,
		});
		expect(other.json()).toEqual({ deleted: 0 });
		const all = await fastify.inject({
			method: "DELETE",
			url: "/memory/user-1",
			headers: KEY,
		});
		expect(all.json()).toEqual({ deleted: items.length });
		expect(consent.forget).toHaveBeenCalledWith("user-1");
		// Apagadas: a pergunta seguinte não lembra (ainda grava a nova troca)
		await ask(RELATED, { token: "user-token", conversationId: CONV_B });
		expect(lastCall()).not.toContain("<memoria_do_cliente>");
	});
});
