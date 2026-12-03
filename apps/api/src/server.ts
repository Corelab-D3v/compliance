import path from "node:path";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { rateLimitOptions } from "@/infra/plugins/rate-limit.js";
import type { IAttachmentsService } from "@/modules/attachments/interfaces/attachments.service.interface.js";
import { env } from "./core/config/env.js";
import { serverOptions } from "./core/config/server-options.js";
import { container, setupContainer } from "./core/di/container.js";
import type { TokenVerifier } from "./infra/auth/token-verifier.js";
import { closeRedis, getRedis } from "./infra/cache/client.js";
import { closeDb, getDb } from "./infra/db/client.js";
import { runMigrations } from "./infra/db/migrate.js";
import authPlugin from "./infra/plugins/auth.plugin.js";
import errorHandlerPlugin from "./infra/plugins/error-handler.plugin.js";
import healthPlugin from "./infra/plugins/health.plugin.js";
import { setNotFoundWithRateLimit } from "./infra/plugins/not-found.js";
import securityEventsPlugin from "./infra/plugins/security-events.plugin.js";
import swaggerPlugin from "./infra/plugins/swagger.plugin.js";
import { initSentry, Sentry } from "./infra/sentry.js";
import { seedDocuments } from "./modules/documents/services/seed.js";
import type { IIncidentsService } from "./modules/incidents/interfaces/incidents.service.interface.js";
import { appModules } from "./modules/index.js";

const fastify = Fastify({
	...serverOptions,
	logger: true,
	disableRequestLogging: env.NODE_ENV === "production",
});

// Zod valida entrada (body, params, query) e serializa a saída de todas as rotas
fastify.setValidatorCompiler(validatorCompiler);
fastify.setSerializerCompiler(serializerCompiler);

async function bootstrap() {
	initSentry();
	await runMigrations(getDb());
	setupContainer(fastify.log);
	await fastify.register(cors, {
		origin: true,
		methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
	});
	await fastify.register(helmet, {
		contentSecurityPolicy: false,
	});
	// Balde por uid (token válido) ou pelo IP do visitante; contadores no Valkey quando há REDIS_URL
	await fastify.register(
		rateLimit,
		rateLimitOptions(getRedis(), {
			max: env.RATE_LIMIT_MAX,
			timeWindow: env.RATE_LIMIT_WINDOW,
		}),
	);
	setNotFoundWithRateLimit(fastify);

	// Upload de documentos: um arquivo por requisição, até 10 MB (PDF); o service aplica o limite por tipo
	await fastify.register(multipart, {
		limits: { fileSize: 10 * 1024 * 1024, files: 1 },
	});
	await fastify.register(swaggerPlugin);
	await fastify.register(errorHandlerPlugin);
	await fastify.register(healthPlugin);
	// Login opcional: preenche request.user quando há ID token válido
	const tokenVerifier = container.resolve<TokenVerifier | null>(
		"tokenVerifier",
	);
	if (!tokenVerifier)
		fastify.log.warn(
			"Login desligado (sem FIREBASE_*): ações da equipe respondem 503",
		);
	await fastify.register(authPlugin, { verifier: tokenVerifier });
	// Eventos suspeitos: grava e avalia as regras de incidente fora do caminho da resposta
	const incidentsService =
		container.resolve<IIncidentsService>("incidentsService");
	await fastify.register(securityEventsPlugin, {
		record: (e) => incidentsService.track(e),
	});
	// Retenção: eventos com mais de 7 dias saem de hora em hora (incidentes ficam)
	const purge = setInterval(
		() => void incidentsService.purgeOldEvents(),
		60 * 60_000,
	);
	purge.unref();
	// Arquivos do visitante: conversa encerrada ou inativa há CONVERSATION_FILES_TTL_HOURS, a cada 10 min
	const attachmentsService =
		container.resolve<IAttachmentsService>("attachmentsService");
	const filesPurge = setInterval(
		() => void attachmentsService.purgeInactive(),
		10 * 60_000,
	);
	filesPurge.unref();
	fastify.addHook("onClose", async () => {
		clearInterval(purge);
		clearInterval(filesPurge);
	});

	await fastify.register(appModules);

	await fastify.ready();
	await fastify.listen({ port: env.PORT, host: "0.0.0.0" });

	// Carga inicial do kit em segundo plano: falha (R2 fora, por exemplo) não derruba a API
	seedDocuments({
		dir: path.resolve(process.cwd(), env.CORPUS_SEED_DIR),
		service: container.resolve("documentsService"),
		repo: container.resolve("documentsRepository"),
		logger: fastify.log,
	}).catch((err) =>
		fastify.log.error(err, "falha na carga inicial dos documentos"),
	);
}

// Graceful Shutdown
const signals = ["SIGINT", "SIGTERM"];
for (const signal of signals) {
	process.on(signal, async () => {
		fastify.log.info(`Received ${signal}, shutting down...`);
		try {
			await fastify.close();
			await closeDb();
			await closeRedis();
			await Sentry.close(2000);
			fastify.log.info("Server closed successfully.");
			process.exit(0);
		} catch (err) {
			fastify.log.error(err);
			process.exit(1);
		}
	});
}

// Erros não capturados: reporta ao Sentry, loga e encerra (estado indefinido)
process.on("uncaughtException", (err) => {
	Sentry.captureException(err);
	fastify.log.fatal(err, "Uncaught exception");
	Sentry.close(2000).finally(() => process.exit(1));
});

process.on("unhandledRejection", (reason) => {
	Sentry.captureException(reason);
	fastify.log.fatal(reason, "Unhandled promise rejection");
	Sentry.close(2000).finally(() => process.exit(1));
});

bootstrap().catch((err) => {
	fastify.log.error(err);
	process.exit(1);
});
