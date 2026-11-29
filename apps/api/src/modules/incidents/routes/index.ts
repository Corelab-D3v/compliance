import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import type { IncidentsController } from "@/modules/incidents/controllers/incidents.controller.js";
import {
	IncidentParamsSchema,
	IncidentSchema,
	ListIncidentsQuerySchema,
	PaginatedIncidentsSchema,
	UpdateIncidentBodySchema,
} from "@/modules/incidents/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Sem login, como o resto da API (decisão do projeto)
export async function incidentsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<IncidentsController>(
		"incidentsController",
	);

	fastify.get(
		"/",
		{
			schema: {
				tags: ["Incidents"],
				summary: "Incidentes de segurança (mais recentes primeiro)",
				querystring: ListIncidentsQuerySchema,
				response: { 200: PaginatedIncidentsSchema },
			},
		},
		controller.list,
	);

	fastify.get(
		"/:id",
		{
			schema: {
				tags: ["Incidents"],
				summary: "Detalhe de um incidente, com a amostra de eventos",
				params: IncidentParamsSchema,
				response: { 200: IncidentSchema, 404: ErrorResponseSchema },
			},
		},
		controller.getById,
	);

	fastify.patch(
		"/:id",
		{
			schema: {
				tags: ["Incidents"],
				summary: "Muda o status (open, acknowledged, resolved)",
				params: IncidentParamsSchema,
				body: UpdateIncidentBodySchema,
				response: {
					200: IncidentSchema,
					400: ErrorResponseSchema,
					404: ErrorResponseSchema,
				},
			},
		},
		controller.update,
	);
}
