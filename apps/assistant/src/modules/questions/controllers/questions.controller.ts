import type { FastifyReply, FastifyRequest } from "fastify";
import type { IInteractionsRecorder } from "@/infra/api/interactions-recorder.js";
import { clientIp } from "@/infra/http/client-ip.js";
import type { IQuestionsService } from "@/modules/questions/interfaces/questions.service.interface.js";
import type { AskBody } from "@/modules/questions/schemas/index.js";
import { PROMPT_VERSION } from "@/modules/questions/services/prompt.js";

export class QuestionsController {
	private service: IQuestionsService;
	private recorder: IInteractionsRecorder;
	constructor({
		questionsService,
		interactionsRecorder,
	}: {
		questionsService: IQuestionsService;
		interactionsRecorder: IInteractionsRecorder;
	}) {
		this.service = questionsService;
		this.recorder = interactionsRecorder;
	}

	ask = async (
		request: FastifyRequest<{ Body: AskBody }>,
		reply: FastifyReply,
	) => {
		const started = Date.now();
		const { reason, referenceDate, ...answer } = await this.service.ask(
			request.body,
		);
		const latencyMs = Date.now() - started;
		const ip = clientIp(request);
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
				ms: latencyMs,
			},
			"answer",
		);
		// Sem await: a resposta não espera a API
		void this.recorder.record({
			question: request.body.question,
			referenceDate,
			...answer,
			reason,
			promptVersion: PROMPT_VERSION,
			model: this.service.model,
			latencyMs,
			clientIp: ip,
		});
		return reply.send(answer);
	};
}
