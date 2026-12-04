import type { FastifyReply, FastifyRequest } from "fastify";
import type {
	MemoryOneParams,
	MemoryUidParams,
} from "@/modules/memory/schemas/index.js";
import type { MemoryService } from "@/modules/memory/services/memory.service.js";

/** Só a API chama (chave interna), com o uid do token que ela verificou em /me/memory. */
export class MemoryController {
	private service: MemoryService;
	constructor({ memoryService }: { memoryService: MemoryService }) {
		this.service = memoryService;
	}

	list = async (
		request: FastifyRequest<{ Params: MemoryUidParams }>,
		reply: FastifyReply,
	) => reply.send({ data: await this.service.list(request.params.uid) });

	deleteAll = async (
		request: FastifyRequest<{ Params: MemoryUidParams }>,
		reply: FastifyReply,
	) =>
		reply.send({ deleted: await this.service.deleteAll(request.params.uid) });

	deleteOne = async (
		request: FastifyRequest<{ Params: MemoryOneParams }>,
		reply: FastifyReply,
	) =>
		reply.send({
			deleted: await this.service.deleteOne(
				request.params.uid,
				request.params.id,
			),
		});
}
