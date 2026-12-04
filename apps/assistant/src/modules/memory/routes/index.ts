import type { FastifyInstance } from "fastify";
import type { ZodTypeProvider } from "fastify-type-provider-zod";
import { container } from "@/core/di/container.js";
import { UnauthorizedError } from "@/core/errors/index.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";
import type { MemoryController } from "@/modules/memory/controllers/memory.controller.js";
import {
	MemoryDeletedSchema,
	MemoryListSchema,
	MemoryOneParamsSchema,
	MemoryUidParamsSchema,
} from "@/modules/memory/schemas/index.js";
import { ErrorResponseSchema } from "@/shared/schemas/common.js";

const INTERNAL =
	"Uso interno (x-internal-key): só a API chama, pelas rotas /me/memory da pessoa logada.";

export async function memoryRoutes(app: FastifyInstance) {
	const fastify = app.withTypeProvider<ZodTypeProvider>();
	const controller = container.resolve<MemoryController>("memoryController");
	fastify.addHook("onRequest", async (request) => {
		if (!hasInternalKey(request))
			throw new UnauthorizedError("Invalid internal key");
	});

	fastify.get(
		"/:uid",
		{
			schema: {
				tags: ["Memory"],
				summary: "Memórias da pessoa, mais recentes primeiro",
				description: INTERNAL,
				params: MemoryUidParamsSchema,
				response: { 200: MemoryListSchema, 401: ErrorResponseSchema },
			},
		},
		controller.list,
	);

	fastify.delete(
		"/:uid",
		{
			schema: {
				tags: ["Memory"],
				summary: "Apaga todas as memórias da pessoa",
				description: INTERNAL,
				params: MemoryUidParamsSchema,
				response: { 200: MemoryDeletedSchema, 401: ErrorResponseSchema },
			},
		},
		controller.deleteAll,
	);

	fastify.delete(
		"/:uid/:id",
		{
			schema: {
				tags: ["Memory"],
				summary: "Apaga uma memória (0 se não for dessa pessoa)",
				description: INTERNAL,
				params: MemoryOneParamsSchema,
				response: { 200: MemoryDeletedSchema, 401: ErrorResponseSchema },
			},
		},
		controller.deleteOne,
	);
}
