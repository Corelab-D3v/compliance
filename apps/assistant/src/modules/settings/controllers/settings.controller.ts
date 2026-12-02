import type { FastifyReply, FastifyRequest } from "fastify";
import { UnauthorizedError } from "@/core/errors/index.js";
import type { ModelOption } from "@/infra/ai/members.js";
import type {
	AssistantSettings,
	ModelSettings,
} from "@/infra/ai/model-settings.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";

/** Configuração em tempo de execução: a allowlist para a API e o aviso de que o admin mudou algo. */
export class SettingsController {
	constructor(
		private deps: {
			modelSettings: ModelSettings;
			modelOptions: ModelOption[];
			settingsDefaults: AssistantSettings;
		},
	) {}

	private body() {
		return {
			options: this.deps.modelOptions,
			defaults: this.deps.settingsDefaults,
			active: this.deps.modelSettings.state,
		};
	}

	/** A API pede para validar o PATCH e mostrar as opções no painel. */
	models = async (request: FastifyRequest, reply: FastifyReply) => {
		if (!hasInternalKey(request))
			throw new UnauthorizedError("Invalid internal key");
		return reply.send(this.body());
	};

	/** A API avisa que a configuração mudou; o assistente relê na hora (sem reiniciar). */
	refresh = async (request: FastifyRequest, reply: FastifyReply) => {
		if (!hasInternalKey(request))
			throw new UnauthorizedError("Invalid internal key");
		await this.deps.modelSettings.refresh();
		return reply.send(this.body());
	};
}
