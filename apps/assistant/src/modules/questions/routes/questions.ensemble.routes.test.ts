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
import { loadCorpus } from "@/infra/corpus/parse.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { ConsensusSchema } from "@/modules/questions/schemas/index.js";
import { CachedQuestionsService } from "@/modules/questions/services/cached-questions.service.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { questionsRoutes } from "./index.js";

// Rotas reais com três membros falsos: o campo `consensus` sai no POST e no SSE, nunca na gravação
describe("POST /question com ensemble", () => {
	let fastify: FastifyInstance;
	const recorder = { record: vi.fn(async () => {}) };
	const REPLY = {
		acao: "responder",
		resposta: "A taxa é de US$ 10.",
		citacoes: ["S1"],
	};
	const member = (model: string, reply: unknown) => ({
		...fakeChat(reply),
		model,
	});

	beforeAll(async () => {
		const service = new CachedQuestionsService({
			uncachedQuestionsService: new QuestionsService({
				embedder: fakeEmbedder,
				chat: fakeChat(REPLY),
				ensemble: [
					member("a", REPLY),
					member("b", { ...REPLY, citacoes: ["S2"] }),
					member("c", REPLY),
				],
				chunksRepository: new MemoryChunksRepository(),
				topK: 4,
				collectionBase: "corpus",
				logger: silentLog,
			}),
		});
		await service.reindex(await loadCorpus(path.resolve("corpus")));
		container.register({
			questionsController: asValue(
				new QuestionsController({
					questionsService: service,
					interactionsRecorder: recorder,
					conversationContext: { recent: async () => ({ turns: [] }) },
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" });
		await fastify.register(errorHandlerPlugin);
		await fastify.register(questionsRoutes, { prefix: "/question" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());

	const payload = {
		question: "Qual a taxa fixa?",
		referenceDate: "2026-10-28",
	};

	it("POST /question devolve o consenso; a gravação não leva o campo", async () => {
		recorder.record.mockClear();
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload,
		});
		expect(res.statusCode).toBe(200);
		const body = res.json();
		expect(body.action).toBe("responder");
		expect(ConsensusSchema.parse(body.consensus)).toMatchObject({
			agreed: 2,
			total: 3,
		});
		expect(
			body.consensus.members.map((m: { model: string }) => m.model),
		).toEqual(["a", "b", "c"]);
		const [record] = recorder.record.mock.calls[0] as unknown as [object];
		expect(record).not.toHaveProperty("consensus");
		expect(record).toMatchObject({ model: "ensemble:a+b+c" });
	});

	it("SSE: o evento answer traz o mesmo consenso", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/question/stream",
			payload,
		});
		const answer = res.payload
			.split("\n\n")
			.find((block) => block.startsWith("event: answer"));
		const data = JSON.parse(
			answer?.split("\n")[1].slice("data: ".length) ?? "",
		);
		expect(data.consensus).toMatchObject({ agreed: 2, total: 3 });
		expect(data.consensus.members[1]).toEqual({
			model: "b",
			action: "responder",
			items: [expect.objectContaining({ document: expect.any(String) })],
		});
	});
});
