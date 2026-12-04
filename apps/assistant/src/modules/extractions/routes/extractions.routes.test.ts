import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterEach, describe, expect, it } from "vitest";
import { container } from "@/core/di/container.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { ExtractionsController } from "@/modules/extractions/controllers/extractions.controller.js";
import { ExtractionsService } from "@/modules/extractions/services/extractions.service.js";
import { silentLog } from "@/testing/fakes.js";
import { extractionsRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";
const body = {
	attachmentId: "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d",
	mime: "application/pdf",
};
const good = {
	tipoDocumento: "ficha_cadastral",
	campos: { nome: "Beatriz Almeida", pep: false },
	legivel: true,
	alertas: [],
};

let fastify: FastifyInstance | undefined;
afterEach(() => fastify?.close());

async function build(withReader = true) {
	const calls: string[] = [];
	container.register({
		extractionsController: asValue(
			new ExtractionsController({
				extractionsService: new ExtractionsService({
					documentReader: withReader
						? {
								model: "fake",
								async readJson() {
									calls.push("read");
									return good;
								},
							}
						: null,
					attachmentBytes: { get: async () => Buffer.from("%PDF-1.7") },
					logger: silentLog,
				}),
			}),
		),
	});
	fastify = Fastify();
	fastify.setValidatorCompiler(validatorCompiler);
	fastify.setSerializerCompiler(serializerCompiler);
	await fastify.register(errorHandlerPlugin);
	await fastify.register(extractionsRoutes);
	await fastify.ready();
	return { app: fastify, calls };
}

const post = (
	app: FastifyInstance,
	payload: object,
	key: string | null = KEY,
) =>
	app.inject({
		method: "POST",
		url: "/attachment-extraction",
		payload,
		headers: key ? { "x-internal-key": key } : {},
	});

describe("POST /attachment-extraction", () => {
	it("devolve os campos lidos", async () => {
		const { app } = await build();
		const res = await post(app, body);
		expect(res.statusCode).toBe(200);
		expect(res.json()).toMatchObject(good);
	});

	it("sem chave interna é 401, antes de ler qualquer coisa", async () => {
		const { app, calls } = await build();
		expect((await post(app, body, null)).statusCode).toBe(401);
		expect((await post(app, {}, "chave-errada")).statusCode).toBe(401);
		expect(calls).toHaveLength(0);
	});

	it("id que não é UUID ou tipo fora da lista é 400", async () => {
		const { app } = await build();
		expect(
			(await post(app, { ...body, attachmentId: "../x" })).statusCode,
		).toBe(400);
		expect((await post(app, { ...body, mime: "text/html" })).statusCode).toBe(
			400,
		);
	});

	it("sem ANTHROPIC_API_KEY é 503", async () => {
		const { app } = await build(false);
		expect((await post(app, body)).statusCode).toBe(503);
	});
});
