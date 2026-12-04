import path from "node:path";
import rateLimit from "@fastify/rate-limit";
import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterEach, describe, expect, it } from "vitest";
import { container } from "@/core/di/container.js";
import { loadCorpus } from "@/infra/corpus/parse.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { InsightsController } from "@/modules/insights/controllers/insights.controller.js";
import { InsightsService } from "@/modules/insights/services/insights.service.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { insightsRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";

let fastify: FastifyInstance | undefined;
afterEach(() => fastify?.close());

async function build({ indexed = true } = {}) {
	const repo = new MemoryChunksRepository();
	const chat = fakeChat({});
	const questions = new QuestionsService({
		embedder: fakeEmbedder,
		chat,
		chunksRepository: repo,
		graphRepository: new MemoryGraphRepository(),
		topK: 4,
		collectionBase: "test",
		logger: silentLog,
	});
	if (indexed)
		await questions.reindex(await loadCorpus(path.resolve("corpus")));
	const service = new InsightsService({
		uncachedQuestionsService: questions,
		chunksRepository: repo,
		embedder: fakeEmbedder,
		logger: silentLog,
	});
	container.register({
		insightsController: asValue(
			new InsightsController({ insightsService: service }),
		),
	});
	fastify = Fastify();
	fastify.setValidatorCompiler(validatorCompiler);
	fastify.setSerializerCompiler(serializerCompiler);
	await fastify.register(rateLimit, { global: false });
	await fastify.register(errorHandlerPlugin);
	await fastify.register(insightsRoutes);
	await fastify.ready();
	return { app: fastify, chat };
}

let visitor = 0;
const trace = (
	app: FastifyInstance,
	payload: object,
	headers: Record<string, string> = {
		"x-internal-key": KEY,
		"x-client-ip": `198.51.100.${++visitor}`,
	},
) => app.inject({ method: "POST", url: "/retrieval/trace", payload, headers });

describe("rotas de inspeção", () => {
	it("GET /graph e /vectors/map são públicos", async () => {
		const { app } = await build();
		const graph = await app.inject({ url: "/graph?date=2026-10-28" });
		expect(graph.statusCode).toBe(200);
		expect(graph.json().date).toBe("2026-10-28");
		const map = await app.inject({ url: "/vectors/map" });
		expect(map.statusCode).toBe(200);
		const [point] = map.json().points;
		expect(Object.keys(point).sort()).toEqual(
			["documento", "id", "item", "titulo", "versao", "x", "y"].sort(),
		);
		const item = await app.inject({ url: `/graph/item/${point.id}` });
		expect(item.statusCode).toBe(200);
		expect(item.json().texto.length).toBeGreaterThan(0);
	});

	it("data inválida é 400, item desconhecido é 404, sem índice é 503", async () => {
		const { app } = await build();
		expect(
			(await app.inject({ url: "/graph?date=28/10/2026" })).statusCode,
		).toBe(400);
		expect((await app.inject({ url: "/graph/item/x" })).statusCode).toBe(404);
		await app.close();
		const { app: empty } = await build({ indexed: false });
		expect((await empty.inject({ url: "/graph" })).statusCode).toBe(503);
	});

	it("POST /retrieval/trace exige a chave antes de validar", async () => {
		const { app } = await build();
		expect((await trace(app, {}, {})).statusCode).toBe(401);
		expect(
			(
				await trace(
					app,
					{ question: "prazo de resgate?" },
					{ "x-internal-key": "errada" },
				)
			).statusCode,
		).toBe(401);
	});

	it("POST /retrieval/trace devolve as etapas sem chamar o chat", async () => {
		const { app, chat } = await build();
		const res = await trace(app, {
			question: "Qual o prazo para pedir resgate?",
			referenceDate: "2026-10-28",
		});
		expect(res.statusCode).toBe(200);
		const body = res.json();
		expect(Object.keys(body).sort()).toEqual(
			[
				"fused",
				"fusion",
				"graph",
				"graphDropped",
				"mentions",
				"mode",
				"question",
				"referenceDate",
				"vector",
			].sort(),
		);
		expect(body.fused[0]).toMatchObject({
			rank: 1,
			documento: expect.any(String),
			origin: expect.stringMatching(/^(vetor|grafo|ambos)$/),
			rrfScore: expect.any(Number),
			insertedByGraph: expect.any(Boolean),
		});
		// Cada trecho diz de que lista veio; quem veio do grafo traz grau, amortecimento e motivos
		for (const f of body.fused) {
			expect(f.vector ?? f.graph).not.toBeNull();
			if (f.graph)
				expect(Object.keys(f.graph).sort()).toEqual(
					["damping", "degree", "points", "rank", "reasons", "rrf"].sort(),
				);
		}
		expect(body.fusion).toEqual({
			rrfK: 60,
			vectorWeight: 1,
			graphWeight: 1,
			hubDamping: 0,
			maxInserts: null,
			graphRag: true,
		});
		expect(chat.calls).toHaveLength(0);
	});

	it("limite próprio por visitante (ASK_RATE_LIMIT_MAX = 3 nos testes)", async () => {
		const { app } = await build();
		const headers = { "x-internal-key": KEY, "x-client-ip": "203.0.113.9" };
		const body = { question: "prazo de resgate?" };
		for (let i = 0; i < 3; i++)
			expect((await trace(app, body, headers)).statusCode).toBe(200);
		expect((await trace(app, body, headers)).statusCode).toBe(429);
		// Outro visitante segue livre
		expect((await trace(app, body)).statusCode).toBe(200);
	});
});
