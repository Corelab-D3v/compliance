import type { FastifyInstance } from "fastify";
import { container } from "@/core/di/container.js";
import type { CorpusController } from "@/modules/questions/controllers/corpus.controller.js";

export async function corpusRoutes(fastify: FastifyInstance) {
	const controller = container.resolve<CorpusController>("corpusController");
	fastify.post(
		"/reindex",
		{
			schema: {
				tags: ["Corpus"],
				summary:
					"Reindexa o corpus a partir da API (uso interno, x-internal-key)",
			},
		},
		controller.reindex,
	);
}
