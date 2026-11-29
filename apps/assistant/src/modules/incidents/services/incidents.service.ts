import type { FastifyBaseLogger } from "fastify";
import { AppError } from "@/core/errors/index.js";
import type { ChatModel } from "@/infra/ai/nvidia.js";
import {
	type IncidentSummary,
	type IncidentSummaryBody,
	IncidentSummarySchema,
} from "@/modules/incidents/schemas/index.js";
import { INCIDENT_SYSTEM_PROMPT, renderIncidentMessage } from "./prompt.js";

const unavailable = () => new AppError("AI unavailable", 503, "AI_UNAVAILABLE");

/** Resumo legível de um incidente. Sem IA, erro do modelo ou resposta fora do formato → 503 (a API usa o texto padrão). */
export class IncidentSummariesService {
	private chat: ChatModel | null;
	private log: FastifyBaseLogger;
	constructor({
		chat,
		logger,
	}: {
		chat: ChatModel | null;
		logger: FastifyBaseLogger;
	}) {
		this.chat = chat;
		this.log = logger;
	}

	async summarize(incident: IncidentSummaryBody): Promise<IncidentSummary> {
		if (!this.chat) throw unavailable();
		let reply: unknown;
		try {
			reply = await this.chat.completeJson(
				INCIDENT_SYSTEM_PROMPT,
				renderIncidentMessage(incident),
			);
		} catch (error) {
			this.log.error({ err: error }, "assistant: incident summary failed");
			throw unavailable();
		}
		const parsed = IncidentSummarySchema.safeParse(reply);
		if (!parsed.success) throw unavailable();
		return parsed.data;
	}
}
