import { z } from "zod";
import {
	DateTimeSchema,
	PaginatedResponse,
	PaginationQuerySchema,
	UuidSchema,
} from "@/shared/schemas/common.js";
import { SearchQuerySchema } from "@/shared/search.js";

// Mesmo contrato do assistente (apps/assistant/src/modules/questions/schemas)
export const AnswerActionSchema = z.enum([
	"responder",
	"abster_e_encaminhar",
	"manter_fontes",
	// Conversa social (oi, obrigado): sem regra, sem fonte, sem encaminhamento e fora da taxa de abstenção
	"conversar",
]);

export const SourceSchema = z.object({
	document: z.string(),
	version: z.string(),
	item: z.string(),
	excerpt: z.string(),
});

/** Qual balão de uma troca a pessoa citou: a resposta da Lina, a própria pergunta ou a resposta da equipe. */
export const ReplyKindSchema = z.enum(["lina", "pergunta", "equipe"]);

export const InteractionSchema = z.object({
	id: UuidSchema,
	question: z.string(),
	referenceDate: z.iso.date(),
	action: AnswerActionSchema,
	answer: z.string(),
	sources: z.array(SourceSchema),
	reason: z.string(),
	promptVersion: z.string(),
	model: z.string().nullable(),
	latencyMs: z.number().int(),
	clientIp: z.string().nullable(),
	conversationId: UuidSchema.nullable(),
	rewrittenQuestion: z.string().nullable(),
	createdAt: DateTimeSchema,
});

export const CreateInteractionBodySchema = z.object({
	/** Gerado pelo assistente, que já o devolveu ao visitante (o web lê a resposta em voz alta por ele). */
	id: UuidSchema.optional(),
	question: z.string().trim().min(1).max(2000),
	referenceDate: z.iso.date(),
	action: AnswerActionSchema,
	answer: z.string().min(1).max(5000),
	sources: z.array(SourceSchema).max(20),
	reason: z.string().min(1).max(50),
	promptVersion: z.string().min(1).max(50),
	model: z.string().max(120).nullable().default(null),
	latencyMs: z.number().int().min(0),
	clientIp: z.union([z.ipv4(), z.ipv6()]).optional(),
	conversationId: UuidSchema.optional(),
	rewrittenQuestion: z.string().min(1).max(1000).optional(),
	/** Mensagem citada (o assistente já conferiu que é da mesma conversa). Só volta nas rotas de conversa. */
	replyToInteractionId: UuidSchema.optional(),
	replyToKind: ReplyKindSchema.optional(),
});

export const CreatedInteractionSchema = InteractionSchema.extend({
	/** Preenchido quando a resposta foi encaminhar para um humano. */
	handoffId: UuidSchema.nullable(),
});

export const InteractionParamsSchema = z.object({ id: UuidSchema });

export const ListInteractionsQuerySchema = PaginationQuerySchema.extend({
	/** Busca por texto, sem acento nem maiúscula (cada palavra em algum campo). */
	q: SearchQuerySchema,
	action: AnswerActionSchema.optional(),
});

export const StatsQuerySchema = z.object({
	from: z.iso.date().optional(),
	to: z.iso.date().optional(),
});

const count = z.number().int();
export const StatsSchema = z.object({
	total: count,
	byAction: z.object({
		responder: count,
		abster_e_encaminhar: count,
		manter_fontes: count,
		/** Conversa social: fora do `total` (não é pergunta sobre regra). */
		conversar: count,
	}),
	/** Encaminhadas ÷ total (sem a conversa social); null quando não há interações. */
	abstentionRate: z.number().nullable(),
	handoffs: z.object({ pending: count, in_progress: count, resolved: count }),
});

export const PaginatedInteractionsSchema = PaginatedResponse(InteractionSchema);

export type CreateInteractionBody = z.infer<typeof CreateInteractionBodySchema>;
export type InteractionParams = z.infer<typeof InteractionParamsSchema>;
export type StatsQuery = z.infer<typeof StatsQuerySchema>;
export type Stats = z.infer<typeof StatsSchema>;
export type ReplyKind = z.infer<typeof ReplyKindSchema>;
export type AnswerAction = z.infer<typeof AnswerActionSchema>;
export type ListInteractionsQuery = z.infer<typeof ListInteractionsQuerySchema>;
