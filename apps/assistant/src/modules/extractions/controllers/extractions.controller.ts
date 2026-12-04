import type { FastifyRequest } from "fastify";
import type { ExtractionBody } from "@/modules/extractions/schemas/index.js";
import type { ExtractionsService } from "@/modules/extractions/services/extractions.service.js";

export class ExtractionsController {
	private service: ExtractionsService;
	constructor({
		extractionsService,
	}: {
		extractionsService: ExtractionsService;
	}) {
		this.service = extractionsService;
	}

	extract = async (request: FastifyRequest<{ Body: ExtractionBody }>) =>
		this.service.extract(request.body);
}
