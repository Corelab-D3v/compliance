import { z } from "zod";

// Mesmo vocabulário do perguntas-gabarito.json, e o mesmo contrato que apps/web valida
export const AnswerActionSchema = z.enum([
	"responder",
	"abster_e_encaminhar",
	"manter_fontes",
]);

export const AskBodySchema = z.object({
	question: z.string().trim().min(3).max(500),
	/** Data a que a pergunta se refere (AAAA-MM-DD). Padrão: hoje em São Paulo. */
	referenceDate: z.iso.date().optional(),
});

export const SourceSchema = z.object({
	document: z.string(),
	version: z.string(),
	item: z.string(),
	excerpt: z.string(),
});

export const AnswerSchema = z.object({
	action: AnswerActionSchema,
	answer: z.string(),
	sources: z.array(SourceSchema),
});

/** O que o modelo devolve. Citações são os rótulos [S1], [S2]... dos trechos enviados a ele. */
export const ModelReplySchema = z.object({
	acao: AnswerActionSchema,
	resposta: z.string().min(1),
	citacoes: z.array(z.string()).default([]),
});

export type AnswerAction = z.infer<typeof AnswerActionSchema>;
export type AskBody = z.infer<typeof AskBodySchema>;
export type Answer = z.infer<typeof AnswerSchema>;
