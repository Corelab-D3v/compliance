import type { Redis } from "ioredis";

/** Redis em memória com só o que o CacheService usa (sem TTL: os testes não esperam o tempo passar). */
export function fakeRedis() {
	const hashes = new Map<string, Map<string, string>>();
	const strings = new Map<string, string>();
	const redis = {
		hashes,
		strings,
		async get(key: string) {
			return strings.get(key) ?? null;
		},
		async set(key: string, value: string) {
			strings.set(key, value);
			return "OK";
		},
		async hget(key: string, field: string) {
			return hashes.get(key)?.get(field) ?? null;
		},
		async del(...keys: string[]) {
			for (const k of keys) {
				hashes.delete(k);
				strings.delete(k);
			}
			return keys.length;
		},
		multi() {
			const ops: (() => void)[] = [];
			const chain = {
				hset(key: string, field: string, value: string) {
					ops.push(() => {
						const h = hashes.get(key) ?? new Map<string, string>();
						h.set(field, value);
						hashes.set(key, h);
					});
					return chain;
				},
				expire() {
					return chain;
				},
				async exec() {
					for (const op of ops) op();
					return [];
				},
			};
			return chain;
		},
	};
	return redis as unknown as Redis & {
		hashes: typeof hashes;
		strings: typeof strings;
	};
}
