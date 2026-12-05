import { z } from "zod";
import { AttachmentExtractionSchema } from "@/modules/attachments/schemas/index.js";
import { HandoffDecisionSchema } from "@/modules/handoffs/schemas/index.js";
import {
	AnswerActionSchema,
	InteractionSchema,
	ReplyKindSchema,
} from "@/modules/interactions/schemas/index.js";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";

export const ConversationParamsSchema = z.object({ id: UuidSchema });

/** IP de quem pergunta agora: só trocas dele entram no contexto. Ausente → contexto vazio. */
export const ConversationContextQuerySchema = z.object({
	clientIp: z.union([z.ipv4(), z.ipv6()]).optional(),
	/** Troca que a pessoa citou: volta em `quoted` só se for desta conversa e do mesmo IP. */
	replyTo: UuidSchema.optional(),
});

export const ListConversationsQuerySchema = PaginationQuerySchema;

export const ConversationSummarySchema = z.object({
	id: UuidSchema,
	startedAt: DateTimeSchema,
	lastAt: DateTimeSchema,
	/** Quantidade de trocas. */
	turns: z.number().int(),
	firstQuestion: z.string(),
	/** IP da primeira troca, mascarado. */
	clientIp: z.string().nullable(),
});

export const PaginatedConversationsSchema = PaginatedResponse(
	ConversationSummarySchema,
);

/**
 * Resposta da equipe a um encaminhamento da conversa. Vai logo depois da troca `interactionId`.
 * Aberto → `aguardando_equipe`, sem texto. Nunca traz quem resolveu.
 */
export const TeamReplySchema = z.object({
	type: z.literal("equipe"),
	interactionId: UuidSchema,
	status: z.enum(["aguardando_equipe", "respondida"]),
	text: z.string().nullable(),
	/** Decisão de cadastro da equipe (só em respondida; null sem decisão). */
	decision: HandoffDecisionSchema.nullable(),
	resolvedAt: DateTimeSchema.nullable(),
	/** Última mudança do encaminhamento; base do `since` em /team-reply. */
	updatedAt: DateTimeSchema,
});

/** Troca na conversa: a interação e a mensagem que ela citou (fora do /interaction público). */
export const ConversationTurnSchema = InteractionSchema.extend({
	replyToInteractionId: UuidSchema.nullable(),
	replyToKind: ReplyKindSchema.nullable(),
});

export const ConversationSchema = z.object({
	id: UuidSchema,
	startedAt: DateTimeSchema,
	lastAt: DateTimeSchema,
	turns: z.array(ConversationTurnSchema),
	/** Encaminhamentos das trocas acima, na ordem delas. */
	teamReplies: z.array(TeamReplySchema),
});

export const TeamRepliesQuerySchema = z.object({
	/** Só o que mudou desde então (use o `checkedAt` da consulta anterior). */
	since: z.iso.datetime({ offset: true }).optional(),
});

export const TeamRepliesSchema = z.object({
	/** Hora desta consulta: mande como `since` na próxima. */
	checkedAt: DateTimeSchema,
	/** Encaminhamentos ainda abertos na conversa: 0 → pode parar de consultar. */
	waiting: z.number().int(),
	data: z.array(TeamReplySchema),
});

export const ContextTurnSchema = z.object({
	question: z.string(),
	answer: z.string(),
	action: AnswerActionSchema,
	/** Resposta da equipe a esta troca (encaminhamento resolvido). Contexto, nunca fonte. */
	teamReply: z.string().optional(),
	/** Decisão de cadastro da equipe e quando ela resolveu: dito como fato da equipe, nunca regra nem fonte. */
	teamDecision: HandoffDecisionSchema.optional(),
	teamResolvedAt: DateTimeSchema.optional(),
});

export const ConversationContextSchema = z.object({
	turns: z.array(ContextTurnSchema),
	/** A troca citada (`replyTo`), fora da janela de tempo; ausente se não for desta conversa e IP. */
	quoted: ContextTurnSchema.optional(),
	/**
	 * Arquivos que o mesmo IP enviou na conversa e o que a Lina leu deles (sem o arquivo): DADO do
	 * cliente para a resposta, nunca fonte.
	 */
	files: z.array(
		z.object({ filename: z.string() }).extend(AttachmentExtractionSchema.shape),
	),
});

export type ConversationParams = z.infer<typeof ConversationParamsSchema>;
export type ConversationContextQuery = z.infer<
	typeof ConversationContextQuerySchema
>;
export type ListConversationsQuery = z.infer<
	typeof ListConversationsQuerySchema
>;
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;
export type ContextTurn = z.infer<typeof ContextTurnSchema>;
export type ConversationContext = z.infer<typeof ConversationContextSchema>;
export type TeamReply = z.infer<typeof TeamReplySchema>;
export type TeamRepliesQuery = z.infer<typeof TeamRepliesQuerySchema>;
