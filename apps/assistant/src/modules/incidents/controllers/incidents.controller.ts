import type { FastifyRequest } from "fastify";
import type { IncidentSummaryBody } from "@/modules/incidents/schemas/index.js";
import type { IncidentSummariesService } from "@/modules/incidents/services/incidents.service.js";

export class IncidentSummariesController {
	private service: IncidentSummariesService;
	constructor({
		incidentSummariesService,
	}: {
		incidentSummariesService: IncidentSummariesService;
	}) {
		this.service = incidentSummariesService;
	}

	summarize = async (request: FastifyRequest<{ Body: IncidentSummaryBody }>) =>
		this.service.summarize(request.body);
}
