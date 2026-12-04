import { z } from "zod";

/**
 * Tipo do fato: vocabulário fechado (chave livre do modelo deriva e anula a substituição), mais
 * `situacao_*` para relatos ("situacao_termo_ciencia"). Vai como atributo no prompt e vira rótulo no web.
 */
export const FactKeySchema = z.union([
	z.enum([
		"perfil_investidor",
		"aporte_pretendido",
		"objetivo",
		"prazo",
		"preferencia_tom",
		"idioma",
	]),
	z.string().regex(/^situacao_[a-z_]{1,30}$/),
]);

/**
 * Saída da extração (objeto no topo: o chat é `json_object`). Cada fato é validado sozinho
 * (`FactKeySchema`): chave fora do vocabulário descarta só aquele fato. Texto limpo e cortado depois.
 */
export const ExtractedFactsSchema = z.object({
	fatos: z.array(z.object({ chave: z.string(), texto: z.string() })),
});

/** Um fato sobre a pessoa como sai para a API (Minha conta, export). O uid nunca sai: é o filtro. */
export const MemoryItemSchema = z.object({
	/** Determinístico por uid + chave: o fato novo da mesma chave substitui o anterior. */
	id: z.uuid(),
	key: FactKeySchema,
	text: z.string(),
	createdAt: z.iso.datetime(),
	conversationId: z.uuid().nullable(),
});
export const MemoryListSchema = z.object({ data: z.array(MemoryItemSchema) });
export const MemoryDeletedSchema = z.object({ deleted: z.number().int() });
export const MemoryUidParamsSchema = z.object({
	uid: z.string().min(1).max(128),
});
export const MemoryOneParamsSchema = MemoryUidParamsSchema.extend({
	id: z.uuid(),
});

export type MemoryItem = z.infer<typeof MemoryItemSchema>;
export type MemoryUidParams = z.infer<typeof MemoryUidParamsSchema>;
export type MemoryOneParams = z.infer<typeof MemoryOneParamsSchema>;
export type ExtractedFacts = z.infer<typeof ExtractedFactsSchema>;
/** Fato da pessoa que vai ao prompt (score 0 quando entrou por recência ou sem busca). */
export type RecalledMemory = {
	id: string;
	key: string;
	text: string;
	createdAt: string;
	score: number;
};
