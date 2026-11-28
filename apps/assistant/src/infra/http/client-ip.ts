import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import type { FastifyRequest } from "fastify";
import { env } from "@/core/config/env.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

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
 * IP de quem perguntou. Pelo site, toda pergunta chega do servidor do Next: ele repassa o IP do
 * visitante em x-client-ip, que só vale junto da chave interna (senão qualquer um furaria o limite).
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
