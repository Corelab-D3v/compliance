import type { FastifyReply, FastifyRequest } from "fastify";
import type { IQuestionsService } from "@/modules/questions/interfaces/questions.service.interface.js";
import type { AskBody } from "@/modules/questions/schemas/index.js";
import { PROMPT_VERSION } from "@/modules/questions/services/prompt.js";

export class QuestionsController {
	private service: IQuestionsService;
	constructor({ questionsService }: { questionsService: IQuestionsService }) {
		this.service = questionsService;
	}

	ask = async (
		request: FastifyRequest<{ Body: AskBody }>,
		reply: FastifyReply,
	) => {
		const started = Date.now();
		const { reason, referenceDate, ...answer } = await this.service.ask(
			request.body,
		);
		// Registro de cada resposta com a fonte (cenário fictício: a pergunta é dado de teste)
		request.log.info(
			{
				event: "answer",
				prompt: PROMPT_VERSION,
				model: this.service.model,
				referenceDate,
				question: request.body.question.slice(0, 300),
				action: answer.action,
				reason,
				sources: answer.sources.map((s) => `${s.document}#${s.item}`),
				ms: Date.now() - started,
			},
			"answer",
		);
		return reply.send(answer);
	};
}
