import type { FastifyInstance } from "fastify";
import { container } from "@/core/di/container.js";
import type { SettingsController } from "@/modules/settings/controllers/settings.controller.js";

export async function settingsRoutes(fastify: FastifyInstance) {
	const controller =
		container.resolve<SettingsController>("settingsController");
	fastify.get(
		"/models",
		{
			schema: {
				tags: ["Settings"],
				summary:
					"Modelos permitidos (allowlist com rótulos), padrão das envs e configuração ativa (uso interno, x-internal-key)",
			},
		},
		controller.models,
	);
	fastify.post(
		"/settings/refresh",
		{
			schema: {
				tags: ["Settings"],
				summary:
					"Relê a configuração do painel na API (uso interno, x-internal-key)",
			},
		},
		controller.refresh,
	);
}
