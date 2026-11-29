import { z } from "zod";
import {
	AnswerActionSchema,
	InteractionSchema,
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

export const ConversationSchema = z.object({
	id: UuidSchema,
	startedAt: DateTimeSchema,
	lastAt: DateTimeSchema,
	turns: z.array(InteractionSchema),
});

export const ContextTurnSchema = z.object({
	question: z.string(),
	answer: z.string(),
	action: AnswerActionSchema,
});

export const ConversationContextSchema = z.object({
	turns: z.array(ContextTurnSchema),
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
