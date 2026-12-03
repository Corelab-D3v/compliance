import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { rateLimitOptions } from "@/infra/plugins/rate-limit.js";
import { CacheService } from "./cache.service.js";
import { redisOptions } from "./client.js";

// Cliente real com as opções de produção apontando para uma porta sem Valkey: tudo segue respondendo
describe("Valkey fora (cliente ioredis real)", () => {
	it("cache e rate limit falham abertos, sem travar nem rejeição solta", async () => {
		const down = new Redis("redis://127.0.0.1:1", redisOptions);
		down.on("error", () => {}); // só o aviso de reconexão; o que importa é o comando falhar
		const fastify = Fastify();
		try {
			const cache = new CacheService({ redis: down });
			const started = Date.now();
			await expect(cache.remember("g", "f", 30, async () => 1)).resolves.toBe(
				1,
			);
			await expect(cache.del("g")).resolves.toBeUndefined();
			await expect(cache.get("k")).resolves.toBeNull();

			await fastify.register(
				rateLimit,
				rateLimitOptions(down, { max: 1, timeWindow: 60_000 }),
			);
			fastify.get("/x", async () => ({ ok: true }));
			const codes = [
				(await fastify.inject("/x")).statusCode,
				(await fastify.inject("/x")).statusCode,
			];
			expect(codes).toEqual([200, 200]);
			expect(Date.now() - started).toBeLessThan(5000);
		} finally {
			await fastify.close();
			down.disconnect();
		}
	}, 10_000);
});
