import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import {
	bearer,
	fakeVerifier,
	registerFakeAuth,
	USER,
} from "@/testing/fake-auth.js";
import { limit, rateLimitOptions } from "./rate-limit.js";

// Mesma ordem do server.ts: rate limit global, depois auth (hook da instância, antes dos de rota).
// /question imita a rota real: limite próprio por fastify.rateLimit, fora do global.
async function build(verifier: typeof fakeVerifier | null = fakeVerifier) {
	const fastify = Fastify();
	await fastify.register(rateLimit, rateLimitOptions(null, 100));
	await registerFakeAuth(fastify, verifier);
	fastify.post(
		"/question",
		{
			config: { rateLimit: false },
			onRequest: fastify.rateLimit(limit(2, "ask")),
		},
		async () => ({ ok: true }),
	);
	await fastify.ready();
	return fastify;
}

describe("rate limit do assistente: balde por uid ou IP", () => {
	let fastify: FastifyInstance;
	afterEach(() => fastify.close());

	const ask = (headers: Record<string, string> = {}) =>
		fastify
			.inject({ method: "POST", url: "/question", headers })
			.then((r) => r.statusCode);

	it("sem token conta pelo IP e esgota no limite", async () => {
		fastify = await build();
		expect([await ask(), await ask(), await ask()]).toEqual([200, 200, 429]);
	});

	it("token inválido não ganha balde nem dá erro: divide o do IP", async () => {
		fastify = await build();
		expect(await ask(bearer("lixo-1"))).toBe(200);
		expect(await ask()).toBe(200);
		expect(await ask(bearer("lixo-2"))).toBe(429);
	});

	it("token válido tem balde próprio, com o dobro do limite", async () => {
		fastify = await build();
		await ask();
		await ask();
		expect(await ask()).toBe(429);
		const user = [await ask(USER), await ask(USER), await ask(USER)];
		expect([...user, await ask(USER)]).toEqual([200, 200, 200, 200]);
		expect(await ask(USER)).toBe(429);
		expect(await ask(bearer("user2-token"))).toBe(200);
	});

	it("verifica o token uma vez só por requisição (global + limite da rota)", async () => {
		fastify = await build();
		fakeVerifier.verify.mockClear();
		await ask(USER);
		expect(fakeVerifier.verify).toHaveBeenCalledTimes(1);
	});

	it("sem FIREBASE_PROJECT_ID token válido também conta pelo IP", async () => {
		fastify = await build(null);
		await ask();
		await ask();
		expect(await ask(USER)).toBe(429);
	});

	it("cada limitador de rota tem chave própria (no Valkey dividiriam o prefixo)", () => {
		const request = { user: { uid: "u" } } as never;
		expect(limit(1, "ask").keyGenerator(request)).toBe("uid:u:ask");
		expect(limit(1, "speech").keyGenerator(request)).toBe("uid:u:speech");
		expect(limit(1).keyGenerator(request)).toBe("uid:u");
	});
});
