import { randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import type { FastifyReply, FastifyRequest } from "fastify";
import { AppError, ServiceUnavailableError } from "@/core/errors/index.js";
import type { IConversationContext } from "@/infra/api/conversation-context.js";
import type { IInteractionsRecorder } from "@/infra/api/interactions-recorder.js";
import { clientIp } from "@/infra/http/client-ip.js";
import type { MemoryService } from "@/modules/memory/services/memory.service.js";
import type { IQuestionsService } from "@/modules/questions/interfaces/questions.service.interface.js";
import {
	type AskBody,
	AskResponseSchema,
	type OnStep,
	type Quote,
	type Turn,
} from "@/modules/questions/schemas/index.js";
import { PROMPT_VERSION } from "@/modules/questions/services/prompt.js";
import { greet } from "@/modules/questions/services/social.js";

const HEARTBEAT_MS = 10_000;

/** Texto do balão citado; "equipe" sem resposta resolvida não tem o que citar. */
const quoteOf = (kind: Quote["kind"], turn: Turn): Quote | undefined => {
	const text =
		kind === "lina"
			? turn.answer
			: kind === "pergunta"
				? turn.question
				: turn.teamReply;
	return text ? { kind, text, question: turn.question } : undefined;
};

export class QuestionsController {
	private service: IQuestionsService;
	private recorder: IInteractionsRecorder;
	private context: IConversationContext;
	private memory: MemoryService | null;
	constructor({
		questionsService,
		interactionsRecorder,
		conversationContext,
		memoryService = null,
	}: {
		questionsService: IQuestionsService;
		interactionsRecorder: IInteractionsRecorder;
		conversationContext: IConversationContext;
		/** Memória entre conversas da pessoa logada; null = desligada (testes antigos). */
		memoryService?: MemoryService | null;
	}) {
		this.service = questionsService;
		this.recorder = interactionsRecorder;
		this.context = conversationContext;
		this.memory = memoryService;
	}

	ask = async (
		request: FastifyRequest<{ Body: AskBody }>,
		reply: FastifyReply,
	) => reply.send(await this.answer(request));

	/**
	 * Mesma pergunta, em SSE: as etapas chegam enquanto acontecem e a resposta só no evento final,
	 * depois das garantias do service. Nenhum texto do modelo sai antes disso.
	 */
	askStream = async (
		request: FastifyRequest<{ Body: AskBody }>,
		reply: FastifyReply,
	) => {
		const stream = new PassThrough();
		// Cliente que fecha a aba não pode derrubar o processo com um write tardio
		stream.on("error", () => {});
		const send = (event: string, data: unknown) => {
			if (!stream.destroyed && !stream.writableEnded)
				stream.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
		};
		// O proxy (Traefik do Coolify) corta conexão ociosa; o comentário mantém viva
		const heartbeat = setInterval(() => {
			if (!stream.destroyed) stream.write(": ping\n\n");
		}, HEARTBEAT_MS);
		const stop = () => clearInterval(heartbeat);
		// Fecha quando a resposta termina ou o cliente cai (o `close` do request dispara já ao ler o corpo)
		reply.raw.on("close", stop);

		void (async () => {
			try {
				const body = await this.answer(request, (step) =>
					send(step.event, step.data),
				);
				send("answer", AskResponseSchema.parse(body));
			} catch (error) {
				// AppError (cota esgotada) tem mensagem para a pessoa e já foi logado
				if (error instanceof AppError)
					send("error", { message: error.message });
				else {
					request.log.error({ err: error }, "assistant: stream failed");
					send("error", { message: "Não foi possível concluir a resposta." });
				}
			} finally {
				stop();
				stream.end();
			}
		})();

		return reply
			.header("Content-Type", "text/event-stream; charset=utf-8")
			.header("Cache-Control", "no-cache")
			.header("X-Accel-Buffering", "no")
			.send(stream);
	};

	/** Pergunta, registro (log e API, uma vez) e corpo da resposta: comum às duas rotas. */
	private answer = async (
		request: FastifyRequest<{ Body: AskBody }>,
		onStep?: OnStep,
	) => {
		const started = Date.now();
		const { question } = request.body;
		const conversationId = request.body.conversationId ?? randomUUID();
		const ip = clientIp(request);
		const { replyTo } = request.body;
		// Histórico só do que o próprio assistente gravou na API, e só do mesmo IP: nunca do navegador.
		// A mensagem citada vem de lá também (o navegador só manda o id); de outra conversa → ignorada
		// Os arquivos (o que foi lido deles) vêm do mesmo lugar, com a mesma regra do IP
		const {
			turns: history,
			quoted: quotedTurn,
			files = [],
		} = request.body.conversationId
			? await this.context.recent(conversationId, ip, replyTo?.interactionId)
			: { turns: [], quoted: undefined, files: [] };
		const quoted = replyTo && quotedTurn && quoteOf(replyTo.kind, quotedTurn);
		// uid só do ID token verificado aqui; a memória só existe para quem consentiu (API)
		const uid = request.user?.uid;
		const memory =
			uid && this.memory ? await this.memory.recallerFor(uid) : undefined;
		const {
			reason,
			referenceDate,
			standaloneQuestion,
			cached,
			consensus,
			config,
			handoffKind,
			...answer
		} = await this.service.ask(
			{
				question,
				referenceDate: request.body.referenceDate,
				history,
				...(quoted && { quoted }),
				files,
				...(memory && { memory }),
			},
			onStep,
		);
		// Cota esgotada: sistema ocupado, não resposta. Não grava (não abre encaminhamento nem
		// entra nas estatísticas e no histórico da conversa); a pessoa vê "tente de novo"
		if (reason === "ai_busy") {
			request.log.warn(
				{ event: "busy", conversationId, ms: Date.now() - started },
				"answer",
			);
			throw new ServiceUnavailableError(answer.answer, "AI_BUSY");
		}
		const latencyMs = Date.now() - started;
		const interactionId = randomUUID();
		// Registro de cada resposta com a fonte (cenário fictício: a pergunta é dado de teste)
		request.log.info(
			{
				event: "answer",
				prompt: PROMPT_VERSION,
				// Configuração que respondeu (painel ou envs): modelo/ensemble e grafo
				model: config.model,
				ensemble: config.ensemble,
				graphRag: config.graphRag,
				referenceDate,
				conversationId,
				turns: history.length,
				files: files.length,
				...(quoted && { replyTo: quoted.kind }),
				question: question.slice(0, 300),
				rewritten: standaloneQuestion?.slice(0, 300),
				action: answer.action,
				reason,
				sources: answer.sources.map((s) => `${s.document}#${s.item}`),
				ms: latencyMs,
				cached: cached ?? false,
				...(consensus && {
					consensus: `${consensus.agreed}/${consensus.total}`,
				}),
			},
			"answer",
		);
		// Sem await: a resposta não espera a API. O Authorization do site liga a interação ao uid (login opcional).
		// Depois do registro, a memória (se a pessoa consentiu; confere de novo na hora). Nenhum dos dois lança
		void this.recorder
			.record(
				{
					id: interactionId,
					question,
					referenceDate,
					...answer,
					reason,
					promptVersion: PROMPT_VERSION,
					// A API aceita até 120 caracteres (o nome do ensemble junta os membros)
					model: config.model?.slice(0, 120) ?? null,
					latencyMs,
					clientIp: ip,
					conversationId,
					...(standaloneQuestion && { rewrittenQuestion: standaloneQuestion }),
					...(quoted &&
						replyTo && {
							replyToInteractionId: replyTo.interactionId,
							replyToKind: replyTo.kind,
						}),
					// Motivo do encaminhamento: só na gravação (a fila da equipe), nunca para a pessoa
					...(answer.action === "abster_e_encaminhar" &&
						handoffKind && { handoffKind }),
				},
				request.headers.authorization,
			)
			.then(async () => {
				if (uid)
					// Só a mensagem dela vai para a extração de fatos: nunca a resposta nem os arquivos
					await this.memory?.remember(uid, {
						question,
						action: answer.action,
						reason,
						conversationId,
					});
			});
		return {
			...answer,
			// Primeiro nome do token só no cumprimento social, só na resposta (nada grava o nome)
			...(reason === "conversa" && {
				answer: greet(answer.answer, request.user?.name),
			}),
			...(consensus && { consensus }),
			config,
			conversationId,
			interactionId,
			rewrittenQuestion: standaloneQuestion,
		};
	};
}
