import { z } from "zod";

/** Um fato que a pessoa contou e a Lina guardou, curto e mascarado (contrato de GET /me/memory). */
export const memoryItemSchema = z.object({
  /** Fixo por tipo: o fato novo do mesmo tipo substitui o anterior. */
  id: z.uuid(),
  /** Tipo do fato (perfil_investidor, aporte_pretendido, situacao_*…); rótulo em lib/fact-label. */
  key: z.string(),
  text: z.string(),
  createdAt: z.string(),
  conversationId: z.uuid().nullable(),
});

export const myMemorySchema = z.object({
  enabled: z.boolean(),
  items: z.array(memoryItemSchema),
});

export const memoryDeletedSchema = z.object({ deleted: z.number() });

export type MemoryItem = z.infer<typeof memoryItemSchema>;
export type MyMemory = z.infer<typeof myMemorySchema>;
