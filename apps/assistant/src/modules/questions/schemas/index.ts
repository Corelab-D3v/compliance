import { z } from "zod";

// Mesmo vocabulário do perguntas-gabarito.json: as únicas ações que o modelo pode devolver
export const ModelActionSchema = z.enum([
	"responder",
	"abster_e_encaminhar",
	"manter_fontes",
]);

/**
 * Ação da resposta, o mesmo contrato que apps/web e apps/api validam. `conversar` (cumprimento,
 * agradecimento) só sai do código (`services/social.ts`), nunca do modelo: sem regra, sem fonte e sem encaminhamento.
 */
export const AnswerActionSchema = z.enum([
	...ModelActionSchema.options,
	"conversar",
]);

/**
 * Por que a Lina encaminhou (vai na gravação, POST /interaction da API): o modelo sugere em
 * `motivo` e o código decide por cima (`services/handoff-kind.ts`). Mesmo enum da API e do web.
 */
export const HandoffKindSchema = z.enum([
	"dossie_completo",
	"divergencia",
	"alerta_arquivo",
	"depende_documento",
	"sem_regra",
]);

/** Qual balão a pessoa citou: a resposta da Lina, a própria pergunta ou a resposta da equipe. */
export const ReplyKindSchema = z.enum(["lina", "pergunta", "equipe"]);

export const AskBodySchema = z.object({
	// 2: "oi" é conversa social (services/social.ts)
	question: z.string().trim().min(2).max(500),
	/** Data a que a pergunta se refere (AAAA-MM-DD). Padrão: hoje em São Paulo. */
	referenceDate: z.iso.date().optional(),
	/** Conversa em andamento: o histórico vem da API, nunca do navegador. */
	conversationId: z.uuid().optional(),
	/**
	 * Mensagem que a pessoa escolheu responder. Só vale se for da mesma conversa (conferido na API);
	 * senão é ignorada em silêncio. Vira contexto da reescrita, nunca fonte.
	 */
	replyTo: z
		.object({ interactionId: z.uuid(), kind: ReplyKindSchema })
		.optional(),
});

export const SourceSchema = z.object({
	document: z.string(),
	version: z.string(),
	item: z.string(),
	excerpt: z.string(),
});

/**
 * Só com ENSEMBLE=on: como os assistentes votaram (sem o texto de nenhum deles).
 * `agreed`: tamanho do maior grupo de respostas iguais (ação + itens citados); `total`: membros.
 * `action` null = o membro não votou (falha de IA ou resposta reprovada pelas garantias).
 */
export const ConsensusSchema = z.object({
	agreed: z.number().int(),
	total: z.number().int(),
	members: z.array(
		z.object({
			model: z.string(),
			action: ModelActionSchema.nullable(),
			items: z.array(z.object({ document: z.string(), item: z.string() })),
		}),
	),
});

export const AnswerSchema = z.object({
	action: AnswerActionSchema,
	answer: z.string(),
	sources: z.array(SourceSchema),
	consensus: ConsensusSchema.optional(),
});

export const AskResponseSchema = AnswerSchema.extend({
	/** Configuração que respondeu (painel do admin ou envs). Opcional para o front. */
	config: z
		.object({
			ensemble: z.boolean(),
			graphRag: z.boolean(),
			model: z.string().nullable(),
		})
		.optional(),
	/** O recebido ou um novo: o front manda de volta na próxima pergunta. */
	conversationId: z.uuid(),
	/** Id com que a resposta é gravada na API (GET /interaction/:id): o web lê em voz alta por ele. */
	interactionId: z.uuid(),
	/** Pergunta completa usada na busca e na resposta, quando a de continuação foi reescrita. */
	rewrittenQuestion: z.string().nullable(),
});

export const TeamDecisionSchema = z.enum([
	"aprovado",
	"complementacao",
	"recusado",
]);
export type TeamDecision = z.infer<typeof TeamDecisionSchema>;

/** Uma troca anterior da conversa, como a API devolve em GET /conversation/:id/context. */
export const TurnSchema = z.object({
	question: z.string(),
	answer: z.string(),
	action: AnswerActionSchema,
	/** Resposta da equipe ao encaminhamento desta troca: só contexto da reescrita, nunca fonte. */
	teamReply: z.string().optional(),
	/** Decisão de cadastro da equipe junto da resposta final; fora do enum é ignorada, nunca derruba o contexto. */
	teamDecision: TeamDecisionSchema.optional().catch(undefined),
	teamResolvedAt: z.string().optional().catch(undefined),
});

/** A mensagem citada, já conferida: o texto do balão escolhido e a pergunta da troca dele. */
export type Quote = {
	kind: z.infer<typeof ReplyKindSchema>;
	text: string;
	/** Pergunta da troca citada (contexto de uma resposta da Lina ou da equipe). */
	question: string;
};

/** O que o modelo devolve. Citações são os rótulos [S1], [S2]... dos trechos enviados a ele. */
export const ModelReplySchema = z.object({
	acao: ModelActionSchema,
	resposta: z.string().min(1),
	citacoes: z.array(z.string()).default([]),
	/** Sugestão do modelo; fora do enum (ou ausente) não derruba a resposta: vira sem_regra no código. */
	motivo: HandoffKindSchema.optional().catch(undefined),
});

export type AnswerAction = z.infer<typeof AnswerActionSchema>;
export type ModelAction = z.infer<typeof ModelActionSchema>;
export type HandoffKind = z.infer<typeof HandoffKindSchema>;
export type AskBody = z.infer<typeof AskBodySchema>;
export type Answer = z.infer<typeof AnswerSchema>;
export type Consensus = z.infer<typeof ConsensusSchema>;
export type Turn = z.infer<typeof TurnSchema>;

/**
 * O que o QuestionsService conta enquanto trabalha (POST /question/stream, issue #1).
 * Nunca leva texto do modelo: a resposta só sai no fim, já verificada.
 */
export const StepEventSchema = z.discriminatedUnion("event", [
	/** Só quando a pergunta de continuação foi reescrita. */
	z.object({
		event: z.literal("rewrite"),
		data: z.object({ rewrittenQuestion: z.string() }),
	}),
	/** Os candidatos (top-k vigente) que vão para o prompt; as fontes oficiais são as citadas no `answer`. */
	z.object({
		event: z.literal("retrieval"),
		data: z.object({
			hits: z.array(
				SourceSchema.extend({
					label: z.string(),
					score: z.number(),
					/** Só com o grafo ligado: "grafo" quando a busca vetorial sozinha não trouxe o trecho. */
					via: z.enum(["vetor", "grafo"]).optional(),
				}),
			),
		}),
	}),
]);

export type StepEvent = z.infer<typeof StepEventSchema>;
export type OnStep = (step: StepEvent) => void;
