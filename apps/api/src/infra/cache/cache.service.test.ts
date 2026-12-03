import type { Redis } from "ioredis";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { fakeRedis } from "@/testing/fake-redis.js";
import { CacheService } from "./cache.service.js";

describe("CacheService", () => {
	describe("sem Redis configurado (no-op)", () => {
		const cache = new CacheService({ redis: null });

		it("get sempre retorna null", async () => {
			await expect(cache.get("any")).resolves.toBeNull();
		});

		it("set e del não lançam erro", async () => {
			await expect(cache.set("k", { a: 1 })).resolves.toBeUndefined();
			await expect(cache.del("k")).resolves.toBeUndefined();
		});
	});

	describe("com Redis", () => {
		let cache: CacheService;
		let mockRedis: { get: Mock; set: Mock; del: Mock };

		beforeEach(() => {
			mockRedis = {
				get: vi.fn(),
				set: vi.fn().mockResolvedValue("OK"),
				del: vi.fn().mockResolvedValue(1),
			};
			cache = new CacheService({
				redis: mockRedis as unknown as Redis,
			});
		});

		it("get desserializa o JSON armazenado", async () => {
			mockRedis.get.mockResolvedValue(JSON.stringify({ id: "1" }));
			await expect(cache.get("k")).resolves.toEqual({ id: "1" });
		});

		it("get retorna null quando a chave não existe", async () => {
			mockRedis.get.mockResolvedValue(null);
			await expect(cache.get("k")).resolves.toBeNull();
		});

		it("set serializa o valor sem TTL", async () => {
			await cache.set("k", { id: "1" });
			expect(mockRedis.set).toHaveBeenCalledWith("k", '{"id":"1"}');
		});

		it("set aplica EX quando há TTL", async () => {
			await cache.set("k", { id: "1" }, 60);
			expect(mockRedis.set).toHaveBeenCalledWith("k", '{"id":"1"}', "EX", 60);
		});

		it("del repassa as chaves", async () => {
			await cache.del("a", "b");
			expect(mockRedis.del).toHaveBeenCalledWith("a", "b");
		});

		it("del é no-op sem chaves", async () => {
			await cache.del();
			expect(mockRedis.del).not.toHaveBeenCalled();
		});
	});

	describe("remember (cache-aside agrupado)", () => {
		it("sem Redis sempre carrega", async () => {
			const cache = new CacheService({ redis: null });
			const load = vi.fn().mockResolvedValue({ a: 1 });
			await cache.remember("g", "f", 30, load);
			await cache.remember("g", "f", 30, load);
			expect(load).toHaveBeenCalledTimes(2);
		});

		it("guarda cada variação num campo e del(grupo) invalida todas", async () => {
			const cache = new CacheService({ redis: fakeRedis() });
			const load = vi.fn(async () => ({ at: new Date(0) }));
			await expect(cache.remember("g", "p1", 30, load)).resolves.toEqual({
				at: new Date(0),
			});
			// Do cache volta JSON: data vira string ISO (DateTimeSchema aceita)
			await expect(cache.remember("g", "p1", 30, load)).resolves.toEqual({
				at: "1970-01-01T00:00:00.000Z",
			});
			await cache.remember("g", "p2", 30, load);
			expect(load).toHaveBeenCalledTimes(2);
			await cache.del("g");
			await cache.remember("g", "p1", 30, load);
			await cache.remember("g", "p2", 30, load);
			expect(load).toHaveBeenCalledTimes(4);
		});

		it("guarda null (ex.: nenhuma avaliação ainda) sem confundir com miss", async () => {
			const cache = new CacheService({ redis: fakeRedis() });
			const load = vi.fn().mockResolvedValue(null);
			await cache.remember("g", "f", 30, load);
			await expect(cache.remember("g", "f", 30, load)).resolves.toBeNull();
			expect(load).toHaveBeenCalledTimes(1);
		});

		it("Redis fora: lê do banco e invalidação não lança", async () => {
			const down = {
				hget: vi.fn().mockRejectedValue(new Error("down")),
				del: vi.fn().mockRejectedValue(new Error("down")),
				multi: () => ({
					hset() {
						return this;
					},
					expire() {
						return this;
					},
					exec: () => Promise.reject(new Error("down")),
				}),
			} as unknown as Redis;
			const cache = new CacheService({ redis: down });
			await expect(cache.remember("g", "f", 30, async () => 42)).resolves.toBe(
				42,
			);
			await expect(cache.del("g")).resolves.toBeUndefined();
		});
	});
});
