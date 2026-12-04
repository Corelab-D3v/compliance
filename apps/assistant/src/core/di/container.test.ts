import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it } from "vitest";
import { setupContainer } from "./container.js";

const logger = {
	info() {},
	warn() {},
	error() {},
} as unknown as FastifyBaseLogger;

// Os testes unitários montam os services à mão; só o container prova que o awilix resolve tudo.
// Resolver não conecta: Qdrant e Postgres só abrem conexão quando usados.
describe("setupContainer", () => {
	it.each([
		"modelSettings",
		"chunksRepository",
		"graphRepository",
		"uncachedQuestionsService",
		"questionsService",
		"incidentSummariesService",
		"insightsService",
		"questionsController",
		"corpusController",
		"speechController",
		"settingsController",
		"incidentSummariesController",
		"insightsController",
		"memoryService",
		"memoryController",
	])("resolve %s", (name) => {
		expect(setupContainer({ logger }).resolve(name)).toBeDefined();
	});
});
