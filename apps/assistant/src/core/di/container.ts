import path from "node:path";
import { asClass, asValue, createContainer, InjectionMode } from "awilix";
import type { FastifyBaseLogger } from "fastify";
import pg from "pg";
import { env } from "@/core/config/env.js";
import { anthropicReader } from "@/infra/ai/anthropic.js";
import { chatFor, modelOptions, parseMembers } from "@/infra/ai/members.js";
import {
	apiSettingsLoader,
	ModelSettings,
	settingsFromEnv,
} from "@/infra/ai/model-settings.js";
import { nvidiaChat, nvidiaEmbedder, nvidiaSpeech } from "@/infra/ai/nvidia.js";
import {
	apiAttachmentBytes,
	noopAttachmentBytes,
} from "@/infra/api/attachment-bytes.js";
import {
	apiConversationContext,
	noopConversationContext,
} from "@/infra/api/conversation-context.js";
import {
	apiInteractionsRecorder,
	noopInteractionsRecorder,
} from "@/infra/api/interactions-recorder.js";
import {
	apiMemoryConsent,
	noopMemoryConsent,
} from "@/infra/api/memory-consent.js";
import { firebaseTokenVerifier } from "@/infra/auth/firebase.js";
import { loadCorpusSource } from "@/infra/corpus/source.js";
import { getQdrant } from "@/infra/vector/qdrant.js";
import { ExtractionsController } from "@/modules/extractions/controllers/extractions.controller.js";
import { ExtractionsService } from "@/modules/extractions/services/extractions.service.js";
import { IncidentSummariesController } from "@/modules/incidents/controllers/incidents.controller.js";
import { IncidentSummariesService } from "@/modules/incidents/services/incidents.service.js";
import { InsightsController } from "@/modules/insights/controllers/insights.controller.js";
import { InsightsService } from "@/modules/insights/services/insights.service.js";
import { MemoryController } from "@/modules/memory/controllers/memory.controller.js";
import { MemoryRepository } from "@/modules/memory/repositories/memory.repository.js";
import { MemoryService } from "@/modules/memory/services/memory.service.js";
import { CorpusController } from "@/modules/questions/controllers/corpus.controller.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { ChunksRepository } from "@/modules/questions/repositories/chunks.repository.js";
import { AgeGraphRepository } from "@/modules/questions/repositories/graph.age-repository.js";
import { MemoryGraphRepository } from "@/modules/questions/repositories/graph.memory-repository.js";
import { CachedQuestionsService } from "@/modules/questions/services/cached-questions.service.js";
import { fusionFromEnv } from "@/modules/questions/services/graph-retrieval.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";
import { SettingsController } from "@/modules/settings/controllers/settings.controller.js";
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

	// Modelo único x ensemble e grafo on/off: escolhidos no painel (API), padrão nas envs
	const options = modelOptions(env);
	const defaults = settingsFromEnv(env);
	const keys = {
		timeoutS: env.AI_TIMEOUT_S,
		nvidia: ai,
		geminiApiKey: env.GEMINI_API_KEY,
		anthropicApiKey: env.ANTHROPIC_API_KEY,
	};
	const modelSettings = new ModelSettings({
		options,
		defaults,
		chatFor: (id) => chatFor(parseMembers(id)[0], keys),
		load: env.API_URL ? apiSettingsLoader({ apiUrl: env.API_URL }) : undefined,
		logger,
	});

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
		// Extração de fatos da memória: o mesmo modelo, com teto baixo (512: o raciocínio também conta)
		factsChat: asValue(
			ai
				? nvidiaChat({ ...ai, model: env.AI_CHAT_MODEL, maxTokens: 512 })
				: null,
		),
		modelSettings: asValue(modelSettings),
		// O ensemble do servidor vem do modelSettings (painel); `ensemble` fixo é só para o eval e os testes
		ensemble: asValue(null),
		modelOptions: asValue(options),
		settingsDefaults: asValue(defaults),
		speech: asValue(
			ai
				? nvidiaSpeech({ ...ai, url: env.AI_TTS_URL, voice: env.AI_TTS_VOICE })
				: null,
		),
		topK: asValue(env.RETRIEVAL_TOP_K),
		memorySearchMax: asValue(env.MEMORY_SEARCH_MAX),
		graphFusion: asValue(fusionFromEnv(env)),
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
		// Leitura dos arquivos do visitante (Claude Sonnet): sem ANTHROPIC_API_KEY fica indisponível
		documentReader: asValue(
			env.ANTHROPIC_API_KEY
				? anthropicReader({
						apiKey: env.ANTHROPIC_API_KEY,
						model: env.AI_ANTHROPIC_MODEL,
						timeoutS: env.AI_TIMEOUT_S,
					})
				: null,
		),
		attachmentBytes: asValue(
			env.API_URL && env.INTERNAL_API_KEY
				? apiAttachmentBytes({
						apiUrl: env.API_URL,
						internalKey: env.INTERNAL_API_KEY,
					})
				: noopAttachmentBytes,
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

		// Memória do cliente: só com o consentimento gravado na API
		memoryConsent: asValue(
			env.API_URL && env.INTERNAL_API_KEY
				? apiMemoryConsent({
						apiUrl: env.API_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopMemoryConsent,
		),

		// Repositories
		chunksRepository: asClass(ChunksRepository).singleton(),
		memoryRepository: asClass(MemoryRepository).singleton(),
		graphPool: asValue(graphPool),
		// Login: null sem FIREBASE_PROJECT_ID (o limite conta só por IP)
		tokenVerifier: asValue(
			env.FIREBASE_PROJECT_ID
				? firebaseTokenVerifier(env.FIREBASE_PROJECT_ID)
				: null,
		),
		// Sempre construído: o painel liga e desliga o GraphRAG sem reiniciar (GRAPH_RAG é só o padrão)
		graphRepository: asValue(
			graphPool
				? new AgeGraphRepository({ graphPool })
				: new MemoryGraphRepository(),
		),

		// Services
		// Quem resolve `questionsService` ganha o cache de respostas validadas (decorator)
		uncachedQuestionsService: asClass(QuestionsService).singleton(),
		questionsService: asClass(CachedQuestionsService).singleton(),
		incidentSummariesService: asClass(IncidentSummariesService).singleton(),
		extractionsService: asClass(ExtractionsService).singleton(),
		memoryService: asClass(MemoryService).singleton(),

		// Controllers
		questionsController: asClass(QuestionsController).singleton(),
		corpusController: asClass(CorpusController).singleton(),
		speechController: asClass(SpeechController).singleton(),
		settingsController: asClass(SettingsController).singleton(),
		memoryController: asClass(MemoryController).singleton(),
		extractionsController: asClass(ExtractionsController).singleton(),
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
