import type { FastifyRequest } from "fastify";
import type { TraceBody } from "@/modules/insights/schemas/index.js";
import type { InsightsService } from "@/modules/insights/services/insights.service.js";

type DateQuery = { Querystring: { date?: string } };

export class InsightsController {
	private service: InsightsService;
	constructor({ insightsService }: { insightsService: InsightsService }) {
		this.service = insightsService;
	}

	graph = (request: FastifyRequest<DateQuery>) =>
		this.service.graph(request.query.date);

	item = (request: FastifyRequest<DateQuery & { Params: { id: string } }>) =>
		this.service.item(request.params.id, request.query.date);

	vectorMap = () => this.service.vectorMap();

	trace = (request: FastifyRequest<{ Body: TraceBody }>) =>
		this.service.trace(request.body);
}
