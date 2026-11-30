import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { FastifyRequest } from "fastify";
import { env } from "@/core/config/env.js";
import { UnauthorizedError } from "@/core/errors/index.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

/** x-internal-key confere com INTERNAL_API_KEY (tempo constante). Sem chave configurada, nunca. */
export const hasInternalKey = (request: FastifyRequest) => {
	const expected = env.INTERNAL_API_KEY;
	const received = request.headers["x-internal-key"];
	return (
		!!expected &&
		typeof received === "string" &&
		timingSafeEqual(digest(received), digest(expected))
	);
};

/**
 * preHandler para rotas que só outro serviço nosso chama (o assistente, o servidor do site).
 * Roda antes do handler, então o corpo (multipart incluso) não é lido sem a chave.
 */
export async function requireInternalKey(request: FastifyRequest) {
	if (!hasInternalKey(request))
		throw new UnauthorizedError("Invalid internal key");
}

/**
 * IP de quem está do outro lado. Pelo site, tudo chega do servidor do Next: ele repassa o IP do
 * visitante em x-client-ip, que só vale junto da chave interna (senão qualquer um furaria o limite).
 * Mesma regra de apps/assistant/src/infra/http/client-ip.ts.
 */
export function clientIp(request: FastifyRequest): string {
	const forwarded = request.headers["x-client-ip"];
	if (
		typeof forwarded === "string" &&
		isIP(forwarded) &&
		hasInternalKey(request)
	)
		return forwarded;
	return request.ip;
}
