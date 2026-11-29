import type { FastifyInstance } from "fastify";
import { incidentSummariesRoutes } from "./incidents/routes/index.js";
import { corpusRoutes } from "./questions/routes/corpus.js";
import { questionsRoutes } from "./questions/routes/index.js";

/** Registro de todos os módulos da aplicação. */
export async function appModules(fastify: FastifyInstance) {
	await fastify.register(questionsRoutes, { prefix: "/questions" });
	await fastify.register(corpusRoutes);
	await fastify.register(incidentSummariesRoutes);
}
