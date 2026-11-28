import { createHash } from "node:crypto";
import path from "node:path";
import { nvidiaChat, nvidiaEmbedder } from "@/ai/nvidia.js";
import { ingest } from "@/assistant/ingest.js";
import { env } from "@/config/env.js";
import { loadCorpus } from "@/corpus/parse.js";
import { qdrantStore } from "@/store/vector-store.js";
import { buildApp } from "./app.js";

const CORPUS_DIR = path.resolve(process.cwd(), "corpus");

async function bootstrap() {
	const corpus = await loadCorpus(CORPUS_DIR);
	const ai = env.NVIDIA_API_KEY
		? {
				apiKey: env.NVIDIA_API_KEY,
				baseUrl: env.AI_BASE_URL,
				timeoutS: env.AI_TIMEOUT_S,
			}
		: null;
	const embedder = ai
		? nvidiaEmbedder({ ...ai, model: env.AI_EMBED_MODEL })
		: null;
	const chat = ai ? nvidiaChat({ ...ai, model: env.AI_CHAT_MODEL }) : null;

	// Coleção versionada: outro texto no corpus ou outro modelo de embedding = outra coleção
	const version = createHash("sha256")
		.update(corpus.hash)
		.update(env.AI_EMBED_MODEL)
		.digest("hex")
		.slice(0, 12);
	const store = qdrantStore({
		url: env.QDRANT_URL,
		apiKey: env.QDRANT_API_KEY,
		base: env.QDRANT_COLLECTION,
		collection: `${env.QDRANT_COLLECTION}_${version}`,
	});

	let ingested = false;
	const app = await buildApp({
		embedder,
		chat,
		store,
		topK: env.RETRIEVAL_TOP_K,
		rateLimitMax: env.RATE_LIMIT_MAX,
		askRateLimitMax: env.ASK_RATE_LIMIT_MAX,
		isIngested: () => ingested,
		logger: true,
	});

	for (const signal of ["SIGINT", "SIGTERM"]) {
		process.on(signal, async () => {
			await app.close();
			process.exit(0);
		});
	}

	await app.listen({ port: env.PORT, host: "0.0.0.0" });

	// Ingestão depois do listen e sem derrubar o processo: se a NVIDIA ou o Qdrant falharem,
	// o serviço continua de pé, as perguntas vão para um humano e tenta de novo.
	const tryIngest = async (attempt = 1): Promise<void> => {
		if (!embedder) {
			app.log.warn(
				"NVIDIA_API_KEY ausente: assistente sem IA, toda pergunta vai para um humano",
			);
			return;
		}
		try {
			const result = await ingest(embedder, store, corpus.chunks);
			ingested = true;
			app.log.info({ ...result, version }, "corpus indexado");
		} catch (error) {
			app.log.error({ err: error, attempt }, "falha ao indexar o corpus");
			setTimeout(
				() => void tryIngest(attempt + 1),
				Math.min(60_000, 5_000 * attempt),
			);
		}
	};
	void tryIngest();
}

bootstrap().catch((err) => {
	console.error(err);
	process.exit(1);
});
