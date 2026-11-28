import fp from "fastify-plugin";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { AppError } from "@/core/errors/index.js";

export default fp(async (fastify) => {
	fastify.setErrorHandler((error, _request, reply) => {
		if (error instanceof AppError) {
			return reply.status(error.statusCode).send({
				statusCode: error.statusCode,
				error: error.code,
				message: error.message,
			});
		}

		if (hasZodFastifySchemaValidationErrors(error)) {
			return reply.status(400).send({
				statusCode: 400,
				error: "VALIDATION_ERROR",
				message: "Validation failed",
				details: error.validation,
			});
		}

		// Limite de requisições (@fastify/rate-limit) já vem com status e mensagem prontos
		if ((error as { statusCode?: number }).statusCode === 429) {
			return reply.status(429).send(error);
		}

		fastify.log.error(error);
		return reply.status(500).send({
			statusCode: 500,
			error: "INTERNAL_ERROR",
			message: "Internal Server Error",
		});
	});
});
