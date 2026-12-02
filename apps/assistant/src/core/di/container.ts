import path from "node:path";
import { asClass, asValue, createContainer, InjectionMode } from "awilix";
import type { FastifyBaseLogger } from "fastify";
import pg from "pg";
import { env } from "@/core/config/env.js";
import { ensembleFromEnv } from "@/infra/ai/members.js";
import { nvidiaChat, nvidiaEmbedder, nvidiaSpeech } from "@/infra/ai/nvidia.js";
import {
	apiConversationContext,
	noopConversationContext,
} from "@/infra/api/conversation-context.js";
import {
	apiInteractionsRecorder,
	noopInteractionsRecorder,
} from "@/infra/api/interactions-recorder.js";
import { loadCorpusSource } from "@/infra/corpus/source.js";
import { getQdrant } from "@/infra/vector/qdrant.js";
import { IncidentSummariesController } from "@/modules/incidents/controllers/incidents.controller.js";
import { IncidentSummariesService } from "@/modules/incidents/services/incidents.service.js";
import { InsightsController } from "@/modules/insights/controllers/insights.controller.js";
import { InsightsService } from "@/modules/insights/services/insights.service.js";
import { CorpusController } from "@/modules/questions/controllers/corpus.controller.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { ChunksRepository } from "@/modules/questions/repositories/chunks.repository.js";
import { AgeGraphRepository } from "@/modules/questions/repositories/graph.age-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import { CachedQuestionsService } from "@/modules/questions/services/cached-questions.service.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { SpeechController } from "@/modules/speech/controllers/speech.controller.js";

export const container = createContainer({
	injectionMode: InjectionMode.PROXY,
});

export function setupContainer({ logger }: { logger: FastifyBaseLogger }) {
	// Sem chave da NVIDIA o assistente sobe mesmo assim e toda pergunta vai para um humano
	const ai = env.NVIDIA_API_KEY
		? {
				apiKey: env.NVIDIA_API_KEY,
				baseUrl: env.AI_BASE_URL,
				timeoutS: env.AI_TIMEOUT_S,
			}
		: null;

	const ensemble = env.ENSEMBLE === "on" ? ensembleFromEnv(env, ai) : null;
	if (ensemble?.skipped.length)
		logger.error(
			{ skipped: ensemble.skipped },
			"ensemble: membro sem chave ficou de fora",
		);
	if (env.ENSEMBLE === "on" && !ensemble?.members)
		logger.error(
			"ensemble: menos de 2 membros com chave, segue com um modelo só",
		);

	// Postgres só do grafo (Apache AGE), separado do banco da API. Cada conexão carrega a extensão.
	const graphPool = env.GRAPH_DATABASE_URL
		? new pg.Pool({ connectionString: env.GRAPH_DATABASE_URL, max: 4 })
		: null;
	graphPool?.on("connect", (client) => {
		client
			.query(`LOAD 'age'; SET search_path = ag_catalog, "$user", public;`)
			.catch((err) => logger.error({ err }, "graph: LOAD 'age' failed"));
	});
	graphPool?.on("error", (err) => logger.error({ err }, "graph: pool error"));

	container.register({
		// Infra
		logger: asValue(logger),
		qdrant: asValue(getQdrant()),
		embedder: asValue(
			ai ? nvidiaEmbedder({ ...ai, model: env.AI_EMBED_MODEL }) : null,
		),
		chat: asValue(ai ? nvidiaChat({ ...ai, model: env.AI_CHAT_MODEL }) : null),
		ensemble: asValue(ensemble?.members ?? null),
		speech: asValue(
			ai
				? nvidiaSpeech({ ...ai, url: env.AI_TTS_URL, voice: env.AI_TTS_VOICE })
				: null,
		),
		topK: asValue(env.RETRIEVAL_TOP_K),
		collectionBase: asValue(env.QDRANT_COLLECTION),
		// Corpus oficial: da API (com a vigência gravada lá) ou, sem ela, os arquivos do repositório
		corpusSource: asValue(() =>
			loadCorpusSource({
				apiUrl: env.API_URL,
				fallbackDir: path.resolve(process.cwd(), "corpus"),
				logger,
			}),
		),

		interactionsRecorder: asValue(
			env.API_URL && env.INTERNAL_API_KEY
				? apiInteractionsRecorder({
						apiUrl: env.API_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopInteractionsRecorder,
		),
		conversationContext: asValue(
			env.API_URL && env.INTERNAL_API_KEY
				? apiConversationContext({
						apiUrl: env.API_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopConversationContext,
		),

		// Repositories
		chunksRepository: asClass(ChunksRepository).singleton(),
		graphPool: asValue(graphPool),
		graphRepository: asValue(
			env.GRAPH_RAG === "off"
				? null
				: graphPool
					? new AgeGraphRepository({ graphPool })
					: new MemoryGraphRepository(),
		),

		// Services
		// Quem resolve `questionsService` ganha o cache de respostas validadas (decorator)
		uncachedQuestionsService: asClass(QuestionsService).singleton(),
		questionsService: asClass(CachedQuestionsService).singleton(),
		incidentSummariesService: asClass(IncidentSummariesService).singleton(),

		// Controllers
		questionsController: asClass(QuestionsController).singleton(),
		corpusController: asClass(CorpusController).singleton(),
		speechController: asClass(SpeechController).singleton(),
		incidentSummariesController: asClass(
			IncidentSummariesController,
		).singleton(),
	});

	// Tela "Como a Lina busca" (só leitura): usa o service real, não o decorator de cache
	container.register({
		insightsService: asClass(InsightsService).singleton(),
		insightsController: asClass(InsightsController).singleton(),
	});

	return container;
}
