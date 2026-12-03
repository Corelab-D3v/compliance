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
import type { ModelSettings } from "./infra/ai/model-settings.js";
import type { TokenVerifier } from "./infra/auth/token-verifier.js";
import { closeRedis, getRedis } from "./infra/cache/client.js";
import { ingestLoop } from "./infra/corpus/ingest-loop.js";
import type { CorpusSnapshot } from "./infra/corpus/source.js";
import authPlugin from "./infra/plugins/auth.plugin.js";
import errorHandlerPlugin from "./infra/plugins/error-handler.plugin.js";
import healthPlugin from "./infra/plugins/health.plugin.js";
import { rateLimitOptions } from "./infra/plugins/rate-limit.js";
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
	const container = setupContainer({ logger: fastify.log });

	await fastify.register(cors, { origin: true, methods: ["GET", "POST"] });
	await fastify.register(helmet, { contentSecurityPolicy: false });
	await fastify.register(
		rateLimit,
		rateLimitOptions(getRedis(), env.RATE_LIMIT_MAX),
	);
	// Depois do rate limit: hook da instância, roda antes dos hooks de rota do limite
	const tokenVerifier = container.resolve<TokenVerifier | null>(
		"tokenVerifier",
	);
	if (!tokenVerifier)
		fastify.log.warn("FIREBASE_PROJECT_ID ausente: o limite conta só por IP");
	await fastify.register(authPlugin, { verifier: tokenVerifier });
	await fastify.register(swaggerPlugin);
	await fastify.register(errorHandlerPlugin);
	await fastify.register(healthPlugin);
	await fastify.register(appModules);

	await fastify.ready();
	await fastify.listen({ port: env.PORT, host: "0.0.0.0" });

	// Configuração do painel: lida depois do listen (a API pode chamar GET /models de volta),
	// quando a API avisa (POST /settings/refresh) e a cada 60 s, caso o aviso se perca
	const settings = container.resolve<ModelSettings>("modelSettings");
	void settings.refresh();
	// unref: não segura o processo no shutdown (depois do listen não dá para pôr hook de onClose)
	setInterval(() => void settings.refresh(), 60_000).unref();

	// Ingestão depois do listen e sem derrubar o processo: se a NVIDIA ou o Qdrant falharem,
	// o serviço continua de pé, as perguntas vão para um humano e tenta de novo.
	const service = container.resolve<IQuestionsService>("questionsService");
	if (!service.model) {
		fastify.log.warn(
			"NVIDIA_API_KEY ausente: toda pergunta vai para um humano",
		);
		return;
	}
	const source =
		container.resolve<() => Promise<CorpusSnapshot>>("corpusSource");
	void ingestLoop({
		ingest: () => service.reindexFrom(source),
		apiUrl: env.API_URL,
		logger: fastify.log,
	});
}

// Graceful Shutdown
for (const signal of ["SIGINT", "SIGTERM"]) {
	process.on(signal, async () => {
		fastify.log.info(`Received ${signal}, shutting down...`);
		await fastify.close();
		await closeRedis();
		process.exit(0);
	});
}

bootstrap().catch((err) => {
	fastify.log.error(err);
	process.exit(1);
});
