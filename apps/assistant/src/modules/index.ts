import type { FastifyInstance } from "fastify";
import { extractionsRoutes } from "./extractions/routes/index.js";
import { incidentSummariesRoutes } from "./incidents/routes/index.js";
import { insightsRoutes } from "./insights/routes/index.js";
import { memoryRoutes } from "./memory/routes/index.js";
import { corpusRoutes } from "./questions/routes/corpus.js";
import { questionsRoutes } from "./questions/routes/index.js";
import { settingsRoutes } from "./settings/routes/index.js";
import { speechRoutes } from "./speech/routes/index.js";

/** Registro de todos os módulos da aplicação. */
export async function appModules(fastify: FastifyInstance) {
	await fastify.register(questionsRoutes, { prefix: "/question" });
	await fastify.register(corpusRoutes);
	await fastify.register(incidentSummariesRoutes);
	await fastify.register(extractionsRoutes);
	await fastify.register(speechRoutes);
	await fastify.register(insightsRoutes);
	await fastify.register(settingsRoutes);
	await fastify.register(memoryRoutes, { prefix: "/memory" });
}
