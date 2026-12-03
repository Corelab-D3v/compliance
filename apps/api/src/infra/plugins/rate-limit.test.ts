import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { Redis } from "ioredis";
import { afterEach, describe, expect, it } from "vitest";
import { bearer, registerFakeAuth, USER } from "@/testing/fake-auth.js";
import { rateLimitOptions } from "./rate-limit.js";

// Mesma ordem do server.ts: rate limit, depois auth (hook da instância, roda antes do hook de rota)
async function build(redis: Redis | null = null) {
	const fastify = Fastify();
	await fastify.register(
		rateLimit,
		rateLimitOptions(redis, { max: 2, timeWindow: 60_000 }),
	);
	await registerFakeAuth(fastify);
	fastify.get("/document", async () => ({ ok: true }));
	await fastify.ready();
	return fastify;
}

describe("rate limit: balde por uid ou IP", () => {
	let fastify: FastifyInstance;
	afterEach(() => fastify.close());

	const hit = (headers: Record<string, string> = {}) =>
		fastify.inject({ url: "/document", headers }).then((r) => r.statusCode);

	it("sem token conta pelo IP e esgota no limite", async () => {
		fastify = await build();
		expect([await hit(), await hit(), await hit()]).toEqual([200, 200, 429]);
	});

	it("token inválido não ganha balde: divide o do IP", async () => {
		fastify = await build();
		await hit();
		await hit();
		expect(await hit(bearer("lixo-1"))).toBe(429);
		expect(await hit(bearer("lixo-2"))).toBe(429);
	});

	it("token válido tem balde próprio, com o dobro do limite", async () => {
		fastify = await build();
		await hit();
		await hit();
		expect(await hit()).toBe(429);
		const user = [await hit(USER), await hit(USER), await hit(USER)];
		expect(user).toEqual([200, 200, 200]);
		expect(await hit(USER)).toBe(200);
		expect(await hit(USER)).toBe(429);
	});

	it("Valkey fora: falha aberta, a requisição passa sem esperar", async () => {
		const down = new Redis("redis://127.0.0.1:1", {
			lazyConnect: true,
			enableOfflineQueue: false,
			maxRetriesPerRequest: 0,
			retryStrategy: () => null,
		});
		fastify = await build(down);
		const started = Date.now();
		expect([await hit(), await hit(), await hit()]).toEqual([200, 200, 200]);
		expect(Date.now() - started).toBeLessThan(1000);
		down.disconnect();
	});
});
