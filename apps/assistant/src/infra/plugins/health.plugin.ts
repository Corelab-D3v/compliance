import fp from "fastify-plugin";
import { container } from "@/core/di/container.js";
import type { IChunksRepository } from "@/modules/questions/interfaces/chunks.repository.interface.js";
import type { IQuestionsService } from "@/modules/questions/interfaces/questions.service.interface.js";

/**
 * - GET /health -> liveness: o processo está de pé (não depende da NVIDIA nem do Qdrant).
 * - GET /ready  -> readiness: Qdrant responde e o corpus está indexado.
 */
export default fp(async (fastify) => {
	fastify.get(
		"/health",
		{ schema: { tags: ["Health"], summary: "Liveness probe" } },
		async () => ({ status: "ok", uptime: process.uptime() }),
	);

	fastify.get(
		"/ready",
		{ schema: { tags: ["Health"], summary: "Readiness probe" } },
		async (_request, reply) => {
			const repo = container.resolve<IChunksRepository>("chunksRepository");
			const service = container.resolve<IQuestionsService>("questionsService");
			const checks = {
				vectorStore: (await repo.ping()) ? "up" : "down",
				corpus: service.isIngested() ? "indexed" : "pending",
				ai: service.model ? "configured" : "disabled",
			};
			const healthy =
				checks.vectorStore === "up" && checks.corpus === "indexed";
			return reply
				.status(healthy ? 200 : 503)
				.send({ status: healthy ? "ok" : "degraded", checks });
		},
	);
});
