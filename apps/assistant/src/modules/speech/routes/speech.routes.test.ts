import rateLimit from "@fastify/rate-limit";
import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterEach, describe, expect, it, vi } from "vitest";
import { container } from "@/core/di/container.js";
import { AIError, type SpeechModel } from "@/infra/ai/nvidia.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { SpeechController } from "@/modules/speech/controllers/speech.controller.js";
import { silentLog } from "@/testing/fakes.js";
import { speechRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";
const WAV = Buffer.from("RIFF....WAVE");

const fakeSpeech = (impl?: () => Promise<Buffer>) => ({
	voice: "fake",
	synthesize: vi.fn(impl ?? (async () => WAV)),
});

let fastify: FastifyInstance | undefined;
afterEach(() => fastify?.close());

async function build(speech: SpeechModel | null) {
	container.register({
		speechController: asValue(
			new SpeechController({ speech, logger: silentLog }),
		),
	});
	fastify = Fastify();
	fastify.setValidatorCompiler(validatorCompiler);
	fastify.setSerializerCompiler(serializerCompiler);
	await fastify.register(rateLimit, { global: false });
	await fastify.register(errorHandlerPlugin);
	await fastify.register(speechRoutes);
	await fastify.ready();
	return fastify;
}

let visitor = 0;
const post = (
	app: FastifyInstance,
	payload: unknown,
	// Um visitante por chamada: o limite (2 no teste) conta antes da validação
	headers: Record<string, string> = {
		"x-internal-key": KEY,
		"x-client-ip": `198.51.100.${++visitor}`,
	},
) =>
	app.inject({
		method: "POST",
		url: "/speech",
		payload: payload as object,
		headers,
	});

describe("POST /speech", () => {
	it("devolve audio/wav", async () => {
		const speech = fakeSpeech();
		const app = await build(speech);
		const res = await post(app, { text: "  A taxa é de US$ 10.  " });
		expect(res.statusCode).toBe(200);
		expect(res.headers["content-type"]).toBe("audio/wav");
		expect(res.rawPayload.equals(WAV)).toBe(true);
		expect(speech.synthesize).toHaveBeenCalledWith(
			"A taxa é de US$ 10.",
			undefined,
		);
	});

	it("voice diego chega ao SpeechModel com o id do Magpie", async () => {
		const speech = fakeSpeech();
		const app = await build(speech);
		const res = await post(app, { text: "oi", voice: "diego" });
		expect(res.statusCode).toBe(200);
		expect(speech.synthesize).toHaveBeenCalledWith(
			"oi",
			"Magpie-Multilingual.PT-BR.Diego",
		);
		await post(app, { text: "oi", voice: "isabela" });
		expect(speech.synthesize).toHaveBeenLastCalledWith(
			"oi",
			"Magpie-Multilingual.PT-BR.Isabela",
		);
	});

	it("voice fora da allowlist (louise, id cru, livre) é 400", async () => {
		const speech = fakeSpeech();
		const app = await build(speech);
		for (const voice of [
			"louise",
			"Magpie-Multilingual.PT-BR.Diego",
			"Diego",
			"",
		])
			expect((await post(app, { text: "oi", voice })).statusCode).toBe(400);
		expect(speech.synthesize).not.toHaveBeenCalled();
	});

	it("sem chave interna é 401 e não chama a NVIDIA", async () => {
		const speech = fakeSpeech();
		const app = await build(speech);
		expect((await post(app, { text: "oi" }, {})).statusCode).toBe(401);
		expect(
			(await post(app, { text: "oi" }, { "x-internal-key": "errada" }))
				.statusCode,
		).toBe(401);
		// Nem chega a validar o corpo
		expect((await post(app, {}, {})).statusCode).toBe(401);
		expect(speech.synthesize).not.toHaveBeenCalled();
	});

	it("texto grande ou vazio é 400", async () => {
		const speech = fakeSpeech();
		const app = await build(speech);
		expect((await post(app, { text: "x".repeat(1001) })).statusCode).toBe(400);
		expect((await post(app, { text: "   " })).statusCode).toBe(400);
		expect((await post(app, {})).statusCode).toBe(400);
		expect(speech.synthesize).not.toHaveBeenCalled();
	});

	it("sem NVIDIA_API_KEY ou com falha da NVIDIA é 503", async () => {
		for (const speech of [
			null,
			fakeSpeech(async () => {
				throw new AIError("NVIDIA /audio/synthesize answered 500");
			}),
		]) {
			const app = await build(speech);
			const res = await post(app, { text: "oi" });
			expect(res.statusCode).toBe(503);
			expect(res.json().error).toBe("SPEECH_UNAVAILABLE");
			await app.close();
		}
	});

	it("limite próprio por visitante (SPEECH_RATE_LIMIT_MAX)", async () => {
		const app = await build(fakeSpeech());
		const as = (ip: string) => ({ "x-internal-key": KEY, "x-client-ip": ip });
		for (let i = 0; i < 2; i++)
			expect(
				(await post(app, { text: "oi" }, as("203.0.113.1"))).statusCode,
			).toBe(200);
		expect(
			(await post(app, { text: "oi" }, as("203.0.113.1"))).statusCode,
		).toBe(429);
		// Outro visitante tem a própria cota
		expect(
			(await post(app, { text: "oi" }, as("203.0.113.2"))).statusCode,
		).toBe(200);
	});
});
