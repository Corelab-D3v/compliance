import fp from "fastify-plugin";
import { hasZodFastifySchemaValidationErrors } from "fastify-type-provider-zod";
import { AppError } from "@/core/errors/index.js";
import { Sentry } from "@/infra/sentry.js";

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

		// Erros do Fastify e de plugins com status de cliente (429 do rate limit, 413 do upload...)
		const status = (error as { statusCode?: number }).statusCode;
		if (status && status >= 400 && status < 500) {
			return reply.status(status).send({
				statusCode: status,
				error: (error as { code?: string }).code ?? "CLIENT_ERROR",
				message: (error as Error).message,
			});
		}

		Sentry.captureException(error);
		fastify.log.error(error);
		return reply.status(500).send({
			statusCode: 500,
			error: "INTERNAL_ERROR",
			message: "Internal Server Error",
		});
	});
});
