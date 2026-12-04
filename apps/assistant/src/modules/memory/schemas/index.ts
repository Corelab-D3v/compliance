import { z } from "zod";

/** Uma memória como sai para a API (Minha conta, export). O uid nunca sai: é o filtro. */
export const MemoryItemSchema = z.object({
	id: z.uuid(),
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
/** Memória parecida com a pergunta, de outra conversa da mesma pessoa. */
export type RecalledMemory = { text: string; createdAt: string; score: number };
