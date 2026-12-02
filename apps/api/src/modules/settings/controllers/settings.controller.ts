import type { FastifyReply, FastifyRequest } from "fastify";
import { uidOf } from "@/infra/plugins/auth.plugin.js";
import type { ISettingsService } from "@/modules/settings/interfaces/index.js";
import type { UpdateAssistantSettingsBody } from "@/modules/settings/schemas/index.js";

export class SettingsController {
	private service: ISettingsService;
	constructor({ settingsService }: { settingsService: ISettingsService }) {
		this.service = settingsService;
	}

	getAssistant = async (_request: FastifyRequest, reply: FastifyReply) =>
		reply.send(await this.service.get());

	updateAssistant = async (
		request: FastifyRequest<{ Body: UpdateAssistantSettingsBody }>,
		reply: FastifyReply,
	) => reply.send(await this.service.update(request.body, uidOf(request)));
}
