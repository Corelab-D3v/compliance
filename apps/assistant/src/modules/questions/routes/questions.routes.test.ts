import path from "node:path";
import rateLimit from "@fastify/rate-limit";
import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { container } from "@/core/di/container.js";
import { ModelSettings } from "@/infra/ai/model-settings.js";
import { AIBusyError } from "@/infra/ai/nvidia.js";
import { noopAttachmentBytes } from "@/infra/api/attachment-bytes.js";
import { loadCorpus } from "@/infra/corpus/parse.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import healthPlugin from "@/infra/plugins/health.plugin.js";
import swaggerPlugin from "@/infra/plugins/swagger.plugin.js";
import { ExtractionsController } from "@/modules/extractions/controllers/extractions.controller.js";
import { ExtractionsService } from "@/modules/extractions/services/extractions.service.js";
import { IncidentSummariesController } from "@/modules/incidents/controllers/incidents.controller.js";
import { IncidentSummariesService } from "@/modules/incidents/services/incidents.service.js";
import { InsightsController } from "@/modules/insights/controllers/insights.controller.js";
import { InsightsService } from "@/modules/insights/services/insights.service.js";
import { MemoryController } from "@/modules/memory/controllers/memory.controller.js";
import { InMemoryMemoryRepository } from "@/modules/memory/repositories/memory.memory-repository.js";
import { MemoryService } from "@/modules/memory/services/memory.service.js";
import { CorpusController } from "@/modules/questions/controllers/corpus.controller.js";
import { QuestionsController } from "@/modules/questions/controllers/questions.controller.js";
import { MemoryChunksRepository } from "@/modules/questions/repositories/chunks.memory-repository.js";
import { CachedQuestionsService } from "@/modules/questions/services/cached-questions.service.js";
import {
	BUSY,
	QuestionsService,
} from "@/modules/questions/services/questions.service.js";
import { REWRITE_PROMPT } from "@/modules/questions/services/rewrite.js";
import { SettingsController } from "@/modules/settings/controllers/settings.controller.js";
import { SpeechController } from "@/modules/speech/controllers/speech.controller.js";
import { fakeChat, fakeEmbedder, silentLog } from "@/testing/fakes.js";
import { appModules } from "../../index.js";

// Cópia do contrato que apps/web valida (features/assistant/types): se a API mudar, este teste quebra.
const webAnswerSchema = z.object({
	interactionId: z.uuid().nullish(),
	action: z.enum([
		"responder",
		"abster_e_encaminhar",
		"manter_fontes",
		"conversar",
	]),
	answer: z.string(),
	sources: z.array(
		z.object({
			document: z.string(),
			version: z.string(),
			item: z.string(),
			excerpt: z.string(),
		}),
	),
});

// Rotas e plugins reais, com IA e banco vetorial falsos no container
describe("POST /question", () => {
	let fastify: FastifyInstance;
	// Grava devagar de propósito: a resposta não pode esperar a API
	const recorder = {
		record: vi.fn(
			() => new Promise<void>((resolve) => setTimeout(resolve, 2000)),
		),
	};

	const REWRITTEN = "Qual a taxa fixa depois de 30 dias?";
	// Como a API: só devolve trocas feitas pelo mesmo IP que pergunta agora
	const OWNER_IP = "10.0.0.42";
	// Mesma pessoa noutros IPs: os testes da citação não gastam o limite por IP do OWNER_IP
	const REPLY_IPS = ["10.0.0.45", "10.0.0.46", "10.0.0.47", "10.0.0.48"];
	// Troca citada que a API confirma (desta conversa e do mesmo IP); marcadores para seguir o texto
	const QUOTED_ID = "7c2d3e4f-6a71-4b8c-9d0e-1f2a3b4c5d6e";
	const quotedTurn = {
		question: "Qual o prazo do resgate?",
		answer: "MARCADOR_LINA o resgate leva 30 dias.",
		action: "abster_e_encaminhar" as const,
		teamReply: "MARCADOR_EQUIPE vale também para a previdência.",
	};
	const conversationContext = {
		recent: vi.fn(
			async (_id: string, ip: string | undefined, replyTo?: string) =>
				ip === OWNER_IP || REPLY_IPS.includes(ip ?? "")
					? {
							turns: [
								{
									question: "Qual a taxa fixa?",
									answer: "US$ 10.",
									action: "responder" as const,
								},
							],
							...(replyTo === QUOTED_ID && { quoted: quotedTurn }),
						}
					: { turns: [] },
		),
	};

	const chat = fakeChat((system: string, user: string) => {
		if (system === REWRITE_PROMPT) return { pergunta: REWRITTEN };
		// Cota da NVIDIA esgotada depois das novas tentativas
		if (user.includes("lotado")) throw new AIBusyError("NVIDIA answered 429");
		// Pergunta-armadilha: o modelo cita um trecho que não foi recuperado
		if (user.includes("rejeitada"))
			return {
				acao: "responder",
				resposta: "TEXTO_DO_MODELO",
				citacoes: ["S9"],
			};
		return {
			acao: "responder",
			resposta: "A taxa é de US$ 10.",
			citacoes: ["S1"],
		};
	});

	const SETTINGS = {
		ensemble: false,
		graphRag: true,
		model: "nvidia:fake-chat",
		members: [],
	};
	beforeAll(async () => {
		const corpus = await loadCorpus(path.resolve("corpus"));
		const chunksRepository = new MemoryChunksRepository();
		const uncached = new QuestionsService({
			embedder: fakeEmbedder,
			chat,
			chunksRepository,
			topK: 4,
			collectionBase: "corpus",
			logger: silentLog,
		});
		// Como no container: as rotas usam o service com cache de respostas validadas
		const questionsService = new CachedQuestionsService({
			uncachedQuestionsService: uncached,
		});
		await questionsService.reindex(corpus);
		container.register({
			chunksRepository: asValue(chunksRepository),
			questionsService: asValue(questionsService),
			questionsController: asValue(
				new QuestionsController({
					questionsService,
					interactionsRecorder: recorder,
					conversationContext,
				}),
			),
			corpusController: asValue(
				new CorpusController({
					questionsService,
					corpusSource: async () => ({ ...corpus, origin: "repo" as const }),
				}),
			),
			speechController: asValue(
				new SpeechController({ speech: null, logger: silentLog }),
			),
			insightsController: asValue(
				new InsightsController({
					insightsService: new InsightsService({
						uncachedQuestionsService: uncached,
						chunksRepository,
						embedder: fakeEmbedder,
						logger: silentLog,
					}),
				}),
			),
			settingsController: asValue(
				new SettingsController({
					modelSettings: new ModelSettings({
						options: [],
						defaults: SETTINGS,
						chatFor: () => chat,
						logger: silentLog,
					}),
					modelOptions: [],
					settingsDefaults: SETTINGS,
				}),
			),
			extractionsController: asValue(
				new ExtractionsController({
					extractionsService: new ExtractionsService({
						documentReader: null,
						attachmentBytes: noopAttachmentBytes,
						logger: silentLog,
					}),
				}),
			),
			memoryController: asValue(
				new MemoryController({
					memoryService: new MemoryService({
						embedder: fakeEmbedder,
						memoryRepository: new InMemoryMemoryRepository(),
						memoryConsent: { enabled: async () => false, forget() {} },
						factsChat: null,
						logger: silentLog,
					}),
				}),
			),
			incidentSummariesController: asValue(
				new IncidentSummariesController({
					incidentSummariesService: new IncidentSummariesService({
						chat: null,
						logger: silentLog,
					}),
				}),
			),
		});

		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" });
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await fastify.register(healthPlugin);
		await fastify.register(appModules);
		await fastify.ready();
	});
	afterAll(() => fastify.close());

	it("grava a interação sem atrasar a resposta", async () => {
		recorder.record.mockClear();
		const started = Date.now();
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
			remoteAddress: "10.0.0.31",
		});
		expect(res.statusCode).toBe(200);
		expect(Date.now() - started).toBeLessThan(1000);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				question: "Qual a taxa fixa?",
				action: "responder",
				sources: expect.any(Array),
				promptVersion: expect.any(String),
				clientIp: "10.0.0.31",
			}),
			undefined,
		);
	});

	it("encaminhamento grava o motivo (handoffKind) só na API, nunca na resposta; responder não grava motivo", async () => {
		recorder.record.mockClear();
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Pergunta rejeitada pelas garantias?" },
			remoteAddress: "10.0.0.37",
		});
		expect(res.statusCode).toBe(200);
		expect(res.json().action).toBe("abster_e_encaminhar");
		expect(res.json()).not.toHaveProperty("handoffKind");
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				action: "abster_e_encaminhar",
				handoffKind: "sem_regra",
			}),
			undefined,
		);
		recorder.record.mockClear();
		await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
			remoteAddress: "10.0.0.37",
		});
		const [recorded] = recorder.record.mock.calls[0] as unknown as [
			Record<string, unknown>,
		];
		expect(recorded.action).toBe("responder");
		expect(recorded).not.toHaveProperty("handoffKind");
	});

	it("conversa social: responde sem modelo e sem fonte, e grava com a razão conversa", async () => {
		recorder.record.mockClear();
		const before = chat.calls.length;
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "oi" },
			remoteAddress: "10.0.0.36",
		});
		expect(res.statusCode).toBe(200);
		const body = res.json();
		expect(webAnswerSchema.parse(body)).toMatchObject({
			action: "conversar",
			sources: [],
		});
		expect(body.answer).toContain("Lina");
		expect(chat.calls.length).toBe(before);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				question: "oi",
				action: "conversar",
				reason: "conversa",
				sources: [],
				id: body.interactionId,
			}),
			undefined,
		);
	});

	it("repassa o Authorization do site à gravação (liga a interação ao uid na API)", async () => {
		recorder.record.mockClear();
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
			headers: { authorization: "Bearer id-token" },
			remoteAddress: "10.0.0.32",
		});
		expect(res.statusCode).toBe(200);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.any(Object),
			"Bearer id-token",
		);
	});

	it("sem conversationId: id novo, sem consultar o contexto", async () => {
		recorder.record.mockClear();
		conversationContext.recent.mockClear();
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
			remoteAddress: "10.0.0.41",
		});
		expect(res.statusCode).toBe(200);
		const { conversationId } = res.json();
		expect(conversationId).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
		);
		expect(conversationContext.recent).not.toHaveBeenCalled();
		expect(res.json().rewrittenQuestion).toBeNull();
		const [recorded] = recorder.record.mock.calls[0] as unknown as [
			Record<string, unknown>,
		];
		expect(recorded.conversationId).toBe(conversationId);
		// Mesmo id na resposta e na gravação: o web lê a resposta em voz alta por ele
		expect(res.json().interactionId).toEqual(expect.any(String));
		expect(recorded.id).toBe(res.json().interactionId);
		expect(recorded).not.toHaveProperty("rewrittenQuestion");
	});

	it("com conversationId: mesmo id, contexto da API e pergunta reescrita gravada", async () => {
		recorder.record.mockClear();
		conversationContext.recent.mockClear();
		const id = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: {
				question: "E depois de 30 dias?",
				referenceDate: "2026-10-28",
				conversationId: id,
			},
			remoteAddress: "10.0.0.42",
		});
		expect(res.statusCode).toBe(200);
		expect(res.json().conversationId).toBe(id);
		expect(res.json()).not.toHaveProperty("standaloneQuestion");
		// Quem pergunta vê como a pergunta foi entendida
		expect(res.json().rewrittenQuestion).toBe(REWRITTEN);
		expect(conversationContext.recent).toHaveBeenCalledWith(
			id,
			OWNER_IP,
			undefined,
		);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				question: "E depois de 30 dias?",
				conversationId: id,
				rewrittenQuestion: REWRITTEN,
			}),
			undefined,
		);
	});

	it("conversationId de outro IP ou nunca visto (o site cria ao abrir o chat): contexto vazio, mesmo id gravado", async () => {
		recorder.record.mockClear();
		conversationContext.recent.mockClear();
		const id = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: {
				question: "E depois de 30 dias?",
				referenceDate: "2026-10-28",
				conversationId: id,
			},
			remoteAddress: "10.0.0.66",
		});
		expect(res.statusCode).toBe(200);
		expect(conversationContext.recent).toHaveBeenCalledWith(
			id,
			"10.0.0.66",
			undefined,
		);
		const [recorded] = recorder.record.mock.calls[0] as unknown as [
			Record<string, unknown>,
		];
		expect(recorded).not.toHaveProperty("rewrittenQuestion");
		expect(recorded.conversationId).toBe(id);
		expect(res.json().conversationId).toBe(id);
	});

	it("replyTo da mesma conversa: a reescrita usa a citada, a gravação leva o id e a citação nunca vira fonte", async () => {
		recorder.record.mockClear();
		conversationContext.recent.mockClear();
		chat.calls.length = 0;
		chat.systems.length = 0;
		const id = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: {
				question: "E isso vale para previdência?",
				referenceDate: "2026-10-28",
				conversationId: id,
				replyTo: { interactionId: QUOTED_ID, kind: "equipe" },
			},
			remoteAddress: REPLY_IPS[0],
		});
		expect(res.statusCode).toBe(200);
		expect(conversationContext.recent).toHaveBeenCalledWith(
			id,
			REPLY_IPS[0],
			QUOTED_ID,
		);
		// Reescrita: o balão escolhido (a resposta da equipe) vai como mensagem citada
		const rewrite = chat.calls[chat.systems.indexOf(REWRITE_PROMPT)];
		expect(rewrite).toContain("<mensagem_citada>");
		expect(rewrite).toContain("MARCADOR_EQUIPE");
		expect(rewrite).toContain("equipe de compliance");
		// Prompt de resposta: só a pergunta reescrita e os trechos recuperados, nada da citada
		const answering = chat.calls.filter(
			(_, i) => chat.systems[i] !== REWRITE_PROMPT,
		);
		expect(answering).toHaveLength(1);
		expect(answering[0]).not.toContain("MARCADOR");
		const body = res.json();
		expect(body.sources.length).toBeGreaterThan(0);
		for (const s of body.sources) {
			expect(s.document).toMatch(/\.(md|pdf)$/);
			expect(s.excerpt).not.toContain("MARCADOR");
		}
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				conversationId: id,
				replyToInteractionId: QUOTED_ID,
				replyToKind: "equipe",
			}),
			undefined,
		);
	});

	it("replyTo de outra conversa (a API não confirma) é ignorado em silêncio", async () => {
		recorder.record.mockClear();
		chat.calls.length = 0;
		chat.systems.length = 0;
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: {
				question: "E isso vale para previdência?",
				referenceDate: "2026-10-28",
				conversationId: "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d",
				replyTo: {
					interactionId: "0f0f0f0f-1a2b-4c3d-8e4f-5a6b7c8d9e0f",
					kind: "lina",
				},
			},
			remoteAddress: REPLY_IPS[1],
		});
		expect(res.statusCode).toBe(200);
		const [recorded] = recorder.record.mock.calls[0] as unknown as [
			Record<string, unknown>,
		];
		expect(recorded).not.toHaveProperty("replyToInteractionId");
		expect(recorded).not.toHaveProperty("replyToKind");
		expect(chat.calls.join()).not.toContain("<mensagem_citada>");
	});

	it("replyTo sem conversationId é ignorado (sem consultar a API); kind fora do vocabulário é 400", async () => {
		recorder.record.mockClear();
		conversationContext.recent.mockClear();
		const replyTo = { interactionId: QUOTED_ID, kind: "lina" };
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "E isso?", referenceDate: "2026-10-28", replyTo },
			remoteAddress: REPLY_IPS[2],
		});
		expect(res.statusCode).toBe(200);
		expect(conversationContext.recent).not.toHaveBeenCalled();
		const [recorded] = recorder.record.mock.calls[0] as unknown as [
			Record<string, unknown>,
		];
		expect(recorded).not.toHaveProperty("replyToInteractionId");
		const bad = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: {
				question: "E isso?",
				replyTo: { ...replyTo, kind: "outro" },
			},
			remoteAddress: REPLY_IPS[3],
		});
		expect(bad.statusCode).toBe(400);
	});

	it("conversationId que não é UUID é 400", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Qual a taxa fixa?", conversationId: "x" },
			remoteAddress: "10.0.0.43",
		});
		expect(res.statusCode).toBe(400);
		expect(res.json().error).toBe("VALIDATION_ERROR");
	});

	it("responde no formato que o front espera", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
		});
		expect(res.statusCode).toBe(200);
		expect(webAnswerSchema.safeParse(res.json()).success).toBe(true);
	});

	it("rejeita pergunta vazia e data inválida", async () => {
		for (const payload of [
			{ question: "" },
			{ question: "Qual a taxa?", referenceDate: "28/10/2026" },
		]) {
			const res = await fastify.inject({
				method: "POST",
				url: "/question",
				payload,
			});
			expect(res.statusCode).toBe(400);
			expect(res.json().error).toBe("VALIDATION_ERROR");
		}
	});

	it("limita perguntas por IP (ASK_RATE_LIMIT_MAX)", async () => {
		const codes: number[] = [];
		for (let i = 0; i < 4; i++) {
			const res = await fastify.inject({
				method: "POST",
				url: "/question",
				payload: { question: "Qual a taxa fixa?" },
				remoteAddress: "10.0.0.9",
			});
			codes.push(res.statusCode);
		}
		expect(codes.at(-1)).toBe(429);
	});

	it("limite conta por usuário repassado pelo site", async () => {
		const ask = (ip: string) =>
			fastify.inject({
				method: "POST",
				url: "/question",
				payload: { question: "Qual a taxa fixa?" },
				remoteAddress: "10.0.0.20",
				headers: {
					"x-internal-key": "test-internal-key-0123456789abcdef",
					"x-client-ip": ip,
				},
			});
		const codes = [];
		for (let i = 0; i < 4; i++) codes.push((await ask("200.1.2.3")).statusCode);
		expect(codes.at(-1)).toBe(429);
		expect((await ask("200.9.9.9")).statusCode).toBe(200);
	});

	it("POST /reindex exige a chave interna", async () => {
		const without = await fastify.inject({ method: "POST", url: "/reindex" });
		expect(without.statusCode).toBe(401);
		const withKey = await fastify.inject({
			method: "POST",
			url: "/reindex",
			headers: { "x-internal-key": "test-internal-key-0123456789abcdef" },
		});
		expect(withKey.statusCode).toBe(202);
	});

	// Eventos na ordem em que chegaram; comentários (`: ping`) ficam de fora
	const parseSse = (payload: string) =>
		payload
			.split("\n\n")
			.filter((block) => block.startsWith("event:"))
			.map((block) => {
				const [event, data] = block.split("\n");
				return {
					event: event.slice("event: ".length),
					data: JSON.parse(data.slice("data: ".length)),
				};
			});
	const stream = (payload: object, remoteAddress: string) =>
		fastify.inject({
			method: "POST",
			url: "/question/stream",
			payload,
			remoteAddress,
		});

	it("stream: retrieval antes do answer, e answer igual ao do POST /question", async () => {
		recorder.record.mockClear();
		const payload = {
			question: "Qual a taxa fixa?",
			referenceDate: "2026-10-28",
		};
		const res = await stream(payload, "10.0.0.51");
		expect(res.statusCode).toBe(200);
		expect(res.headers["content-type"]).toBe(
			"text/event-stream; charset=utf-8",
		);
		expect(res.headers["cache-control"]).toBe("no-cache");
		expect(res.headers["x-accel-buffering"]).toBe("no");
		const events = parseSse(res.payload);
		expect(events.map((e) => e.event)).toEqual(["retrieval", "answer"]);
		expect(events[0].data.hits[0]).toEqual({
			label: "S1",
			document: expect.any(String),
			version: expect.any(String),
			item: expect.any(String),
			excerpt: expect.any(String),
			score: expect.any(Number),
		});
		// Grava uma vez, como o POST /question
		expect(recorder.record).toHaveBeenCalledTimes(1);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({ clientIp: "10.0.0.51", action: "responder" }),
			undefined,
		);

		const json = await fastify.inject({
			method: "POST",
			url: "/question",
			payload,
			remoteAddress: "10.0.0.52",
		});
		const { conversationId, interactionId, ...answer } = events[1].data;
		expect(conversationId).toEqual(expect.any(String));
		expect(interactionId).toEqual(expect.any(String));
		expect({
			...json.json(),
			conversationId: undefined,
			interactionId: undefined,
		}).toEqual({
			...answer,
			conversationId: undefined,
			interactionId: undefined,
		});
	});

	it("stream: continuação emite rewrite antes do retrieval", async () => {
		const res = await stream(
			{
				question: "E depois de 30 dias?",
				referenceDate: "2026-10-28",
				conversationId: "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d",
			},
			OWNER_IP,
		);
		const events = parseSse(res.payload);
		expect(events.map((e) => e.event)).toEqual([
			"rewrite",
			"retrieval",
			"answer",
		]);
		expect(events[0].data).toEqual({ rewrittenQuestion: REWRITTEN });
		expect(events[2].data.rewrittenQuestion).toBe(REWRITTEN);
	});

	it("stream: sem trecho vigente vai direto ao answer de encaminhamento", async () => {
		const res = await stream(
			{ question: "Qual a taxa fixa?", referenceDate: "1990-01-01" },
			"10.0.0.53",
		);
		const events = parseSse(res.payload);
		expect(events.map((e) => e.event)).toEqual(["answer"]);
		expect(events[0].data).toMatchObject({
			action: "abster_e_encaminhar",
			sources: [],
		});
	});

	it("stream: resposta rejeitada pela verificação não deixa sair texto do modelo", async () => {
		const res = await stream(
			{
				question: "Pergunta rejeitada sobre a taxa",
				referenceDate: "2026-10-28",
			},
			"10.0.0.54",
		);
		const events = parseSse(res.payload);
		expect(events.map((e) => e.event)).toEqual(["retrieval", "answer"]);
		expect(events[1].data.action).toBe("abster_e_encaminhar");
		expect(res.payload).not.toContain("TEXTO_DO_MODELO");
	});

	it("cache: a mesma pergunta não chama o modelo de novo, mas cada pedido é gravado com o próprio id", async () => {
		const payload = {
			question: "Qual o prazo de resgate?",
			referenceDate: "2026-10-28",
		};
		const ask = (remoteAddress: string) =>
			fastify.inject({
				method: "POST",
				url: "/question",
				payload,
				remoteAddress,
			});
		const first = await ask("10.0.0.61");
		recorder.record.mockClear();
		const calls = chat.calls.length;
		const second = await ask("10.0.0.62");
		expect(second.statusCode).toBe(200);
		expect(chat.calls.length).toBe(calls);
		expect(second.json().answer).toBe(first.json().answer);
		expect(second.json().interactionId).not.toBe(first.json().interactionId);
		expect(recorder.record).toHaveBeenCalledTimes(1);
		expect(recorder.record).toHaveBeenCalledWith(
			expect.objectContaining({
				id: second.json().interactionId,
				clientIp: "10.0.0.62",
				reason: "answered",
			}),
			undefined,
		);
		expect(recorder.record.mock.calls[0]).not.toHaveProperty("0.cached");

		// SSE com acerto de cache: retrieval e answer na hora, mesmo contrato
		const res = await stream(
			{ ...payload, question: "qual o prazo de resgate" },
			"10.0.0.63",
		);
		expect(chat.calls.length).toBe(calls);
		const events = parseSse(res.payload);
		expect(events.map((e) => e.event)).toEqual(["retrieval", "answer"]);
		expect(events[0].data.hits[0].label).toBe("S1");
		expect(events[1].data.answer).toBe(first.json().answer);
	});

	it("cota esgotada: 503 com a mensagem, sem gravar nem encaminhar", async () => {
		recorder.record.mockClear();
		const res = await fastify.inject({
			method: "POST",
			url: "/question",
			payload: {
				question: "Pergunta com sistema lotado",
				referenceDate: "2026-10-28",
			},
			remoteAddress: "10.0.0.64",
		});
		expect(res.statusCode).toBe(503);
		expect(res.json()).toMatchObject({ error: "AI_BUSY", message: BUSY });
		expect(recorder.record).not.toHaveBeenCalled();
	});

	it("stream com cota esgotada: evento error com a mensagem, sem gravar", async () => {
		recorder.record.mockClear();
		const res = await stream(
			{
				question: "Outra pergunta com sistema lotado",
				referenceDate: "2026-10-28",
			},
			"10.0.0.65",
		);
		const events = parseSse(res.payload);
		expect(events.at(-1)).toEqual({ event: "error", data: { message: BUSY } });
		expect(events.map((e) => e.event)).not.toContain("answer");
		expect(recorder.record).not.toHaveBeenCalled();
	});

	it("stream: corpo inválido é 400 em JSON", async () => {
		const res = await stream({ question: "" }, "10.0.0.55");
		expect(res.statusCode).toBe(400);
		expect(res.json().error).toBe("VALIDATION_ERROR");
	});

	it("stream e POST /question dividem o mesmo limite", async () => {
		const ask = (url: string) =>
			fastify.inject({
				method: "POST",
				url,
				payload: { question: "Qual a taxa fixa?" },
				remoteAddress: "10.0.0.56",
			});
		const codes = [];
		for (const url of [
			"/question",
			"/question/stream",
			"/question",
			"/question/stream",
		])
			codes.push((await ask(url)).statusCode);
		expect(codes.at(-1)).toBe(429);
	});

	it("health, ready e documentação", async () => {
		expect((await fastify.inject({ url: "/health" })).statusCode).toBe(200);
		expect((await fastify.inject({ url: "/ready" })).json().checks.corpus).toBe(
			"indexed",
		);
		const spec = fastify.swagger() as { paths: Record<string, unknown> };
		expect(spec.paths["/question"]).toBeDefined();
		expect(spec.paths["/question/stream"]).toBeDefined();
		expect(spec.paths["/incident-summary"]).toBeDefined();
		expect(
			Object.keys(spec.paths).filter((p) => p !== "/" && p.endsWith("/")),
		).toEqual([]);
	});
});
