import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { UnauthorizedError } from "@/core/errors/index.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";
import type { IncidentSummariesController } from "@/modules/incidents/controllers/incidents.controller.js";
import {
	IncidentSummaryBodySchema,
	IncidentSummarySchema,
} from "@/modules/incidents/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

export async function incidentSummariesRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<IncidentSummariesController>(
		"incidentSummariesController",
	);

	fastify.post(
		"/incident-summaries",
		{
			// Chave antes da validação: sem ela é 401, qualquer que seja o corpo
			onRequest: async (request) => {
				if (!hasInternalKey(request))
					throw new UnauthorizedError("Invalid internal key");
			},
			schema: {
				tags: ["Incidents"],
				summary:
					"Resumo de um incidente de segurança (uso interno, x-internal-key)",
				body: IncidentSummaryBodySchema,
				response: {
					200: IncidentSummarySchema,
					400: ErrorResponseSchema,
					401: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.summarize,
	);
}
