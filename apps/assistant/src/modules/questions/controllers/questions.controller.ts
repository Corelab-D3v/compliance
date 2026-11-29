import { randomUUID } from "node:crypto";
import type { FastifyReply, FastifyRequest } from "fastify";
import type { IConversationContext } from "@/infra/api/conversation-context.js";
import type { IInteractionsRecorder } from "@/infra/api/interactions-recorder.js";
import { clientIp } from "@/infra/http/client-ip.js";
import type { IQuestionsService } from "@/modules/questions/interfaces/questions.service.interface.js";
import type { AskBody } from "@/modules/questions/schemas/index.js";
import { PROMPT_VERSION } from "@/modules/questions/services/prompt.js";

export class QuestionsController {
	private service: IQuestionsService;
	private recorder: IInteractionsRecorder;
	private context: IConversationContext;
	constructor({
		questionsService,
		interactionsRecorder,
		conversationContext,
	}: {
		questionsService: IQuestionsService;
		interactionsRecorder: IInteractionsRecorder;
		conversationContext: IConversationContext;
	}) {
		this.service = questionsService;
		this.recorder = interactionsRecorder;
		this.context = conversationContext;
	}

	ask = async (
		request: FastifyRequest<{ Body: AskBody }>,
		reply: FastifyReply,
	) => {
		const started = Date.now();
		const { question } = request.body;
		const conversationId = request.body.conversationId ?? randomUUID();
		const ip = clientIp(request);
		// Histórico só do que o próprio assistente gravou na API, e só do mesmo IP: nunca do navegador
		const history = request.body.conversationId
			? await this.context.recent(conversationId, ip)
			: [];
		const { reason, referenceDate, standaloneQuestion, ...answer } =
			await this.service.ask({
				question,
				referenceDate: request.body.referenceDate,
				history,
			});
		const latencyMs = Date.now() - started;
		// Registro de cada resposta com a fonte (cenário fictício: a pergunta é dado de teste)
		request.log.info(
			{
				event: "answer",
				prompt: PROMPT_VERSION,
				model: this.service.model,
				referenceDate,
				conversationId,
				turns: history.length,
				question: question.slice(0, 300),
				rewritten: standaloneQuestion?.slice(0, 300),
				action: answer.action,
				reason,
				sources: answer.sources.map((s) => `${s.document}#${s.item}`),
				ms: latencyMs,
			},
			"answer",
		);
		// Sem await: a resposta não espera a API
		void this.recorder.record({
			question,
			referenceDate,
			...answer,
			reason,
			promptVersion: PROMPT_VERSION,
			model: this.service.model,
			latencyMs,
			clientIp: ip,
			conversationId,
			...(standaloneQuestion && { rewrittenQuestion: standaloneQuestion }),
		});
		return reply.send({
			...answer,
			conversationId,
			rewrittenQuestion: standaloneQuestion,
		});
	};
}
