import rateLimit from "@fastify/rate-limit";
import Fastify, { type FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { clientIp } from "./internal-key.js";

const KEY = "test-internal-key-0123456789abcdef";

// Mesmo registro do server.ts: o balde do limite é o clientIp
describe("rate limit por clientIp", () => {
	let fastify: FastifyInstance;
	beforeEach(async () => {
		fastify = Fastify();
		await fastify.register(rateLimit, {
			max: 2,
			timeWindow: 60_000,
			keyGenerator: clientIp,
		});
		fastify.get("/evaluation", async () => ({ ok: true }));
		await fastify.ready();
	});
	afterEach(() => fastify.close());

	const hit = (headers: Record<string, string>) =>
		fastify.inject({ url: "/evaluation", headers }).then((r) => r.statusCode);

	it("com a chave, cada visitante repassado tem o próprio balde", async () => {
		const a = { "x-internal-key": KEY, "x-client-ip": "200.1.1.1" };
		const b = { "x-internal-key": KEY, "x-client-ip": "200.2.2.2" };
		expect([await hit(a), await hit(a), await hit(a)]).toEqual([200, 200, 429]);
		expect(await hit(b)).toBe(200);
	});

	it("sem a chave (ou com chave errada) o x-client-ip é ignorado: conta pelo IP da conexão", async () => {
		expect(await hit({ "x-client-ip": "200.1.1.1" })).toBe(200);
		expect(
			await hit({ "x-internal-key": "errada", "x-client-ip": "200.2.2.2" }),
		).toBe(200);
		expect(await hit({ "x-client-ip": "200.3.3.3" })).toBe(429);
	});
});
