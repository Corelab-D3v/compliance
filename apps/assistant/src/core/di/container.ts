import { asClass, asValue, createContainer, InjectionMode } from "awilix";
import type { FastifyBaseLogger } from "fastify";
import { env } from "@/core/config/env.js";
import { nvidiaChat, nvidiaEmbedder } from "@/infra/ai/nvidia.js";
import {
	apiInteractionsRecorder,
	noopInteractionsRecorder,
} from "@/infra/api/interactions-recorder.js";
import type { Chunk } from "@/infra/corpus/parse.js";
import { getQdrant } from "@/infra/vector/qdrant.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { ChunksRepository } from "@/modules/questions/repositories/chunks.repository.js";
import { QuestionsService } from "@/modules/questions/services/questions.service.js";

export const container = createContainer({
	injectionMode: InjectionMode.PROXY,
});

export function setupContainer({
	logger,
	corpusChunks,
	collection,
}: {
	logger: FastifyBaseLogger;
	corpusChunks: Chunk[];
	/** Nome versionado da coleção (base + hash do corpus e do modelo). */
	collection: string;
}) {
	// Sem chave da NVIDIA o assistente sobe mesmo assim e toda pergunta vai para um humano
	const ai = env.NVIDIA_API_KEY
		? {
				apiKey: env.NVIDIA_API_KEY,
				baseUrl: env.AI_BASE_URL,
				timeoutS: env.AI_TIMEOUT_S,
			}
		: null;

	container.register({
		// Infra
		logger: asValue(logger),
		qdrant: asValue(getQdrant()),
		embedder: asValue(
			ai ? nvidiaEmbedder({ ...ai, model: env.AI_EMBED_MODEL }) : null,
		),
		chat: asValue(ai ? nvidiaChat({ ...ai, model: env.AI_CHAT_MODEL }) : null),
		corpusChunks: asValue(corpusChunks),
		topK: asValue(env.RETRIEVAL_TOP_K),
		collection: asValue(collection),
		collectionBase: asValue(env.QDRANT_COLLECTION),

		interactionsRecorder: asValue(
			env.API_URL && env.INTERNAL_API_KEY
				? apiInteractionsRecorder({
						apiUrl: env.API_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopInteractionsRecorder,
		),

		// Repositories
		chunksRepository: asClass(ChunksRepository).singleton(),

		// Services
		questionsService: asClass(QuestionsService).singleton(),

		// Controllers
		questionsController: asClass(QuestionsController).singleton(),
	});

	return container;
}
