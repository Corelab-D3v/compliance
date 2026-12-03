import type { RateLimitPluginOptions } from "@fastify/rate-limit";
import type { FastifyRequest } from "fastify";
import type { Redis } from "ioredis";
import { clientIp } from "./internal-key.js";

/**
 * Balde do limite. `request.user` só existe com ID token verificado pelo auth.plugin (hook de
 * onRequest da instância, que o Fastify roda antes do hook de rota do rate limit), então o token
 * é verificado uma vez só e token inválido cai no IP em vez de ganhar balde próprio.
 */
export const rateLimitKey = (request: FastifyRequest) =>
	request.user ? `uid:${request.user.uid}` : `ip:${clientIp(request)}`;

/**
 * Opções do @fastify/rate-limit. Com Redis (Valkey) os contadores sobrevivem a reinícios e valem
 * entre instâncias; sem ele, memória. Valkey fora: `skipOnError` deixa passar (falha aberta), porque
 * a API não pode parar por causa do contador; as rotas sensíveis seguem protegidas por chave/admin.
 * Logado ganha o dobro: o balde é de uma conta Firebase (não de um IP que o NAT divide), e o painel
 * da equipe faz várias chamadas por tela.
 */
export function rateLimitOptions(
	redis: Redis | null,
	base: { max: number; timeWindow: string | number },
): RateLimitPluginOptions {
	return {
		max: (_request, key) => (key.startsWith("uid:") ? base.max * 2 : base.max),
		timeWindow: base.timeWindow,
		keyGenerator: rateLimitKey,
		skipOnError: true,
		...(redis && { redis }),
	};
}
