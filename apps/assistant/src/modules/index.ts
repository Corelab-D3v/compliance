import type { FastifyInstance } from "fastify";
import { corpusRoutes } from "./questions/routes/corpus.js";
import { questionsRoutes } from "./questions/routes/index.js";

/** Registro de todos os módulos da aplicação. */
export async function appModules(fastify: FastifyInstance) {
	await fastify.register(questionsRoutes, { prefix: "/questions" });
	await fastify.register(corpusRoutes);
}
