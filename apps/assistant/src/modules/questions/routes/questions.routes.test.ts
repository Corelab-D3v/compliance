import path from "node:path";
import rateLimit from "@fastify/rate-limit";
import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { container } from "@/core/di/container.js";
import { loadCorpus } from "@/infra/corpus/parse.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import healthPlugin from "@/infra/plugins/health.plugin.js";
import swaggerPlugin from "@/infra/plugins/swagger.plugin.js";
import { IncidentSummariesController } from "@/modules/incidents/controllers/incidents.controller.js";
import { IncidentSummariesService } from "@/modules/incidents/services/incidents.service.js";
import { CorpusController } from "@/modules/questions/controllers/corpus.controller.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { appModules } from "../../index.js";

// Cópia do contrato que apps/web valida (features/assistant/types): se a API mudar, este teste quebra.
const webAnswerSchema = z.object({
	action: z.enum(["responder", "abster_e_encaminhar", "manter_fontes"]),
	answer: z.string(),
	sources: z.array(
		z.object({
			document: z.string(),
			version: z.string(),
			item: z.string(),
			excerpt: z.string(),
		}),
	),
});

// Rotas e plugins reais, com IA e banco vetorial falsos no container
describe("POST /questions", () => {
	let fastify: FastifyInstance;
	// Grava devagar de propósito: a resposta não pode esperar a API
	const recorder = {
		record: vi.fn(
			() => new Promise<void>((resolve) => setTimeout(resolve, 2000)),
		),
	};

	beforeAll(async () => {
		const corpus = await loadCorpus(path.resolve("corpus"));
		const chunksRepository = new MemoryChunksRepository();
		const questionsService = new QuestionsService({
			embedder: fakeEmbedder,
			chat: fakeChat({
				acao: "responder",
				resposta: "A taxa é de US$ 10.",
				citacoes: ["S1"],
			}),
			chunksRepository,
			topK: 4,
			collectionBase: "corpus",
			logger: silentLog,
		});
		await questionsService.reindex(corpus);
		container.register({
			chunksRepository: asValue(chunksRepository),
			questionsService: asValue(questionsService),
			questionsController: asValue(
				new QuestionsController({
					questionsService,
					interactionsRecorder: recorder,
				}),
			),
			corpusController: asValue(
				new CorpusController({
					questionsService,
					corpusSource: async () => ({ ...corpus, origin: "repo" as const }),
				}),
			),
			incidentSummariesController: asValue(
				new IncidentSummariesController({
					incidentSummariesService: new IncidentSummariesService({
						chat: null,
						logger: silentLog,
					}),
				}),
			),
		});

		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" });
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await fastify.register(healthPlugin);
		await fastify.register(appModules);
		await fastify.ready();
	});
	afterAll(() => fastify.close());

	it("grava a interação sem atrasar a resposta", async () => {
		recorder.record.mockClear();
		const started = Date.now();
		const res = await fastify.inject({
			method: "POST",
			url: "/questions",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
			remoteAddress: "10.0.0.31",
		});
		expect(res.statusCode).toBe(200);
		expect(Date.now() - started).toBeLessThan(1000);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				question: "Qual a taxa fixa?",
				action: "responder",
				sources: expect.any(Array),
				promptVersion: expect.any(String),
				clientIp: "10.0.0.31",
			}),
		);
	});

	it("responde no formato que o front espera", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/questions",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
		});
		expect(res.statusCode).toBe(200);
		expect(webAnswerSchema.safeParse(res.json()).success).toBe(true);
	});

	it("rejeita pergunta vazia e data inválida", async () => {
		for (const payload of [
			{ question: "" },
			{ question: "Qual a taxa?", referenceDate: "28/10/2026" },
		]) {
			const res = await fastify.inject({
				method: "POST",
				url: "/questions",
				payload,
			});
			expect(res.statusCode).toBe(400);
			expect(res.json().error).toBe("VALIDATION_ERROR");
		}
	});

	it("limita perguntas por IP (ASK_RATE_LIMIT_MAX)", async () => {
		const codes: number[] = [];
		for (let i = 0; i < 4; i++) {
			const res = await fastify.inject({
				method: "POST",
				url: "/questions",
				payload: { question: "Qual a taxa fixa?" },
				remoteAddress: "10.0.0.9",
			});
			codes.push(res.statusCode);
		}
		expect(codes.at(-1)).toBe(429);
	});

	it("limite conta por usuário repassado pelo site", async () => {
		const ask = (ip: string) =>
			fastify.inject({
				method: "POST",
				url: "/questions",
				payload: { question: "Qual a taxa fixa?" },
				remoteAddress: "10.0.0.20",
				headers: {
					"x-internal-key": "test-internal-key-0123456789abcdef",
					"x-client-ip": ip,
				},
			});
		const codes = [];
		for (let i = 0; i < 4; i++) codes.push((await ask("200.1.2.3")).statusCode);
		expect(codes.at(-1)).toBe(429);
		expect((await ask("200.9.9.9")).statusCode).toBe(200);
	});

	it("POST /reindex exige a chave interna", async () => {
		const without = await fastify.inject({ method: "POST", url: "/reindex" });
		expect(without.statusCode).toBe(401);
		const withKey = await fastify.inject({
			method: "POST",
			url: "/reindex",
			headers: { "x-internal-key": "test-internal-key-0123456789abcdef" },
		});
		expect(withKey.statusCode).toBe(202);
	});

	it("health, ready e documentação", async () => {
		expect((await fastify.inject({ url: "/health" })).statusCode).toBe(200);
		expect((await fastify.inject({ url: "/ready" })).json().checks.corpus).toBe(
			"indexed",
		);
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(spec.paths["/questions/"]).toBeDefined();
	});
});
