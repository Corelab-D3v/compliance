import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { requireAdmin } from "@/infra/plugins/auth.plugin.js";
import type { SettingsController } from "@/modules/settings/controllers/settings.controller.js";
import {
	AssistantSettingsResponseSchema,
	UpdateAssistantSettingsBodySchema,
} from "@/modules/settings/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

// Leitura pública (a banca vê qual modo está ativo); mudar é ação da equipe (admin)
export async function settingsRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller =
		container.resolve<SettingsController>("settingsController");

	fastify.get(
		"/assistant",
		{
			schema: {
				tags: ["Settings"],
				summary:
					"Configuração do assistente (modelo único x ensemble, GraphRAG) e modelos permitidos",
				response: { 200: AssistantSettingsResponseSchema },
			},
		},
		controller.getAssistant,
	);

	fastify.patch(
		"/assistant",
		{
			preValidation: requireAdmin,
			schema: {
				tags: ["Settings"],
				summary: "Troca a configuração do assistente (vale sem reiniciar)",
				description:
					"Exige login de admin (Authorization: Bearer <ID token do Firebase> com a custom claim): 401 sem token válido, 403 sem a claim, 503 com o login desligado. Só ids de `options` com `available: true` (400 fora da lista); 503 se o assistente não respondeu e não há lista para conferir.",
				body: UpdateAssistantSettingsBodySchema,
				response: {
					200: AssistantSettingsResponseSchema,
					400: ErrorResponseSchema,
					401: ErrorResponseSchema,
					403: ErrorResponseSchema,
					503: ErrorResponseSchema,
				},
			},
		},
		controller.updateAssistant,
	);
}
