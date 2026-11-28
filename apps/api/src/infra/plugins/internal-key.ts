import { createHash, timingSafeEqual } from "node:crypto";
import type { FastifyRequest } from "fastify";
import { env } from "@/core/config/env.js";
import { UnauthorizedError } from "@/core/errors/index.js";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * preHandler para rotas que só outro serviço nosso chama (ex.: o assistente gravando interações).
 * Compara o header x-internal-key com INTERNAL_API_KEY em tempo constante.
 */
export async function requireInternalKey(request: FastifyRequest) {
	const expected = env.INTERNAL_API_KEY;
	const received = request.headers["x-internal-key"];
	if (
		!expected ||
		typeof received !== "string" ||
		!timingSafeEqual(digest(received), digest(expected))
	) {
		throw new UnauthorizedError("Invalid internal key");
	}
}
