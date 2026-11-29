import type { FastifyInstance } from "fastify";

/**
 * 404 com o rate limit global (o @fastify/rate-limit só cobre rotas registradas).
 * Mesmo corpo do 404 padrão do Fastify. Chamar depois de registrar o rate-limit.
 */
export function setNotFoundWithRateLimit(fastify: FastifyInstance) {
	fastify.setNotFoundHandler(
		{ preHandler: fastify.rateLimit() },
		(request, reply) => {
			const { url, method } = request.raw;
			reply.code(404).send({
				message: `Route ${method}:${url} not found`,
				error: "Not Found",
				statusCode: 404,
			});
		},
	);
}
