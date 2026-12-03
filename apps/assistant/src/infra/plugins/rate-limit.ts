import type { RateLimitPluginOptions } from "@fastify/rate-limit";
import type { FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import { clientIp } from "@/infra/http/client-ip.js";

/**
 * Balde do limite. `request.user` só existe com ID token verificado pelo auth.plugin, então token
 * inválido cai no IP do visitante (x-client-ip assinado pelo site, ou o IP da conexão) em vez de
 * ganhar balde próprio.
 */
export const rateLimitKey = (request: FastifyRequest) =>
	request.user ? `uid:${request.user.uid}` : `ip:${clientIp(request)}`;

/**
 * `max` por minuto, o dobro para logado (o balde é de uma conta, não de um IP que o NAT divide).
 * `scope` separa os limitadores de rota (fastify.rateLimit): no Valkey eles saem todos com o mesmo
 * prefixo (o plugin não sabe a rota) e, sem o escopo na chave, pergunta, voz e trace somariam juntos.
 */
export const limit = (max: number, scope?: string) => ({
	max: (_request: FastifyRequest, key: string) =>
		key.startsWith("uid:") ? max * 2 : max,
	timeWindow: "1 minute",
	keyGenerator: (request: FastifyRequest) =>
		scope ? `${rateLimitKey(request)}:${scope}` : rateLimitKey(request),
});

/**
 * Opções globais do @fastify/rate-limit (os limitadores de rota herdam). Com Valkey os contadores
 * sobrevivem a reinícios; sem ele, memória. Valkey fora: `skipOnError` deixa passar (falha aberta),
 * porque o chat não pode parar por causa do contador. Prefixo próprio para não dividir o balde com a
 * API se as duas usarem o mesmo Valkey.
 */
export function rateLimitOptions(
	redis: Redis | null,
	max: number,
): RateLimitPluginOptions {
	return {
		...limit(max),
		skipOnError: true,
		nameSpace: "assistant-rate-limit-",
		...(redis && { redis }),
	};
}
