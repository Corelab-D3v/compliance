import type { Redis } from "ioredis";

/**
 * Cache simples baseado em Redis (Valkey) com serialização JSON.
 * Se o Redis não estiver configurado (`redis === null`), todas as operações
 * viram no-op (sempre cache miss), então o app funciona sem Redis.
 * Redis fora também nunca derruba a requisição: leitura vira miss, escrita e invalidação são ignoradas
 * (o TTL curto limita quanto tempo um valor velho sobrevive).
 */
export class CacheService {
	private redis: Redis | null;

	constructor({ redis }: { redis: Redis | null }) {
		this.redis = redis;
	}

	async get<T>(key: string): Promise<T | null> {
		if (!this.redis) return null;
		const value = await this.redis.get(key).catch(() => null);
		return value ? (JSON.parse(value) as T) : null;
	}

	/** `ttlSeconds` opcional define a expiração da chave. */
	async set(key: string, value: unknown, ttlSeconds?: number): Promise<void> {
		if (!this.redis) return;
		const payload = JSON.stringify(value);
		const write = ttlSeconds
			? this.redis.set(key, payload, "EX", ttlSeconds)
			: this.redis.set(key, payload);
		await write.catch(() => {});
	}

	async del(...keys: string[]): Promise<void> {
		if (!this.redis || keys.length === 0) return;
		await this.redis.del(...keys).catch(() => {});
	}

	/**
	 * Cache-aside agrupado: o grupo é um hash com um campo por variação da consulta (página, filtro),
	 * então `del(group)` invalida todas de uma vez. O grupo expira `ttlSeconds` após o primeiro preenchimento.
	 * shortcut: uma escrita que invalida entre o load e o hset deixa o valor velho até o TTL; com TTL curto basta.
	 */
	async remember<T>(
		group: string,
		field: string,
		ttlSeconds: number,
		load: () => Promise<T>,
	): Promise<T> {
		if (!this.redis) return load();
		const hit = await this.redis.hget(group, field).catch(() => null);
		if (hit !== null) return JSON.parse(hit) as T;
		const value = await load();
		await this.redis
			.multi()
			.hset(group, field, JSON.stringify(value))
			.expire(group, ttlSeconds, "NX")
			.exec()
			.catch(() => {});
		return value;
	}
}
