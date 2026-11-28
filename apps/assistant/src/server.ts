import { createHash } from "node:crypto";
import path from "node:path";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { env } from "./core/config/env.js";
import { serverOptions } from "./core/config/server-options.js";
import { setupContainer } from "./core/di/container.js";
import { loadCorpus } from "./infra/corpus/parse.js";
import { clientIp } from "./infra/http/client-ip.js";
import errorHandlerPlugin from "./infra/plugins/error-handler.plugin.js";
import healthPlugin from "./infra/plugins/health.plugin.js";
import swaggerPlugin from "./infra/plugins/swagger.plugin.js";
import { appModules } from "./modules/index.js";
import type { IQuestionsService } from "./modules/questions/interfaces/questions.service.interface.js";

const fastify = Fastify({
	...serverOptions,
	logger: true,
	disableRequestLogging: env.NODE_ENV === "production",
});

// Zod valida entrada e serializa a saída de todas as rotas
fastify.setValidatorCompiler(validatorCompiler);
fastify.setSerializerCompiler(serializerCompiler);

async function bootstrap() {
	// Só corpus/ é indexado; eval/ (gabarito e cópia adversarial) fica fora
	const corpus = await loadCorpus(path.resolve(process.cwd(), "corpus"));
	// Coleção versionada: outro texto no corpus ou outro modelo de embedding = outra coleção
	const version = createHash("sha256")
		.update(corpus.hash)
		.update(env.AI_EMBED_MODEL)
		.digest("hex")
		.slice(0, 12);
	const container = setupContainer({
		logger: fastify.log,
		corpusChunks: corpus.chunks,
		collection: `${env.QDRANT_COLLECTION}_${version}`,
	});

	await fastify.register(cors, { origin: true, methods: ["GET", "POST"] });
	await fastify.register(helmet, { contentSecurityPolicy: false });
	await fastify.register(rateLimit, {
		max: env.RATE_LIMIT_MAX,
		timeWindow: "1 minute",
		keyGenerator: clientIp,
	});
	await fastify.register(swaggerPlugin);
	await fastify.register(errorHandlerPlugin);
	await fastify.register(healthPlugin);
	await fastify.register(appModules);

	await fastify.ready();
	await fastify.listen({ port: env.PORT, host: "0.0.0.0" });

	// Ingestão depois do listen e sem derrubar o processo: se a NVIDIA ou o Qdrant falharem,
	// o serviço continua de pé, as perguntas vão para um humano e tenta de novo.
	const service = container.resolve<IQuestionsService>("questionsService");
	const tryIngest = async (attempt = 1): Promise<void> => {
		if (!service.model) {
			fastify.log.warn(
				"NVIDIA_API_KEY ausente: toda pergunta vai para um humano",
			);
			return;
		}
		try {
			const result = await service.ingest();
			fastify.log.info({ ...result, version }, "corpus indexado");
		} catch (error) {
			fastify.log.error({ err: error, attempt }, "falha ao indexar o corpus");
			setTimeout(
				() => void tryIngest(attempt + 1),
				Math.min(60_000, 5_000 * attempt),
			);
		}
	};
	void tryIngest();
}

// Graceful Shutdown
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, async () => {
		fastify.log.info(`Received ${signal}, shutting down...`);
		await fastify.close();
		process.exit(0);
	});
}

bootstrap().catch((err) => {
	fastify.log.error(err);
	process.exit(1);
});
