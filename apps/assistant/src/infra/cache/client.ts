import { Redis, type RedisOptions } from "ioredis";
import { env } from "@/core/config/env.js";

let redis: Redis | null = null;

export const redisOptions: RedisOptions = {
	maxRetriesPerRequest: 3,
	// Valkey fora não pode segurar a pergunta: o comando falha rápido e o limite deixa passar
	commandTimeout: 500,
};

/** Conexão (singleton) com o Valkey dos contadores do limite, ou `null` sem `REDIS_URL`. */
export function getRedis(): Redis | null {
	if (!env.REDIS_URL) return null;
	if (!redis) redis = new Redis(env.REDIS_URL, redisOptions);
	return redis;
}

export async function closeRedis() {
	if (redis) {
		await redis.quit();
		redis = null;
	}
}
