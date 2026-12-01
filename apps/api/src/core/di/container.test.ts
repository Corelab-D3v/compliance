import type { FastifyBaseLogger } from "fastify";
import { afterAll, describe, expect, it } from "vitest";
import { closeDb } from "@/infra/db/client.js";
import { setupContainer } from "./container.js";

const logger = {
	info() {},
	warn() {},
	error() {},
} as unknown as FastifyBaseLogger;

afterAll(() => closeDb());

// Os testes unitários constroem as classes direto; só o container prova que o awilix resolve tudo
describe("setupContainer", () => {
	it.each([
		"interactionsService",
		"interactionsController",
		"handoffsService",
		"handoffsController",
		"documentsService",
		"documentsController",
		"fileChecker",
		"attachmentsService",
		"attachmentsController",
		"evaluationsService",
		"evaluationsController",
		"securityEventsRepository",
		"incidentsRepository",
		"incidentEnricher",
		"incidentsService",
		"incidentsController",
		"conversationsRepository",
		"conversationsService",
		"conversationsController",
		"meRepository",
		"meService",
		"meController",
	])("resolve %s", (name) => {
		expect(setupContainer(logger).resolve(name)).toBeDefined();
	});
});
