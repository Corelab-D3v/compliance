import type { FastifyReply, FastifyRequest } from "fastify";
import { UnauthorizedError } from "@/core/errors/index.js";
import type { CorpusSnapshot } from "@/infra/corpus/source.js";
import { hasInternalKey } from "@/infra/http/client-ip.js";
import type { IQuestionsService } from "@/modules/questions/interfaces/questions.service.interface.js";

export class CorpusController {
	private service: IQuestionsService;
	private source: () => Promise<CorpusSnapshot>;
	constructor({
		questionsService,
		corpusSource,
	}: {
		questionsService: IQuestionsService;
		corpusSource: () => Promise<CorpusSnapshot>;
	}) {
		this.service = questionsService;
		this.source = corpusSource;
	}

	/** A API avisa que os documentos mudaram; a reindexação roda em segundo plano. */
	reindex = async (request: FastifyRequest, reply: FastifyReply) => {
		if (!hasInternalKey(request))
			throw new UnauthorizedError("Invalid internal key");
		void this.source()
			.then((corpus) => this.service.reindex(corpus))
			.then((r) => request.log.info(r, "corpus reindexado"))
			.catch((err) => request.log.error({ err }, "falha ao reindexar"));
		return reply.status(202).send({ status: "accepted" });
	};
}
