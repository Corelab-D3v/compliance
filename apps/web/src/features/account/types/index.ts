import { z } from "zod";

/** Uma memória que a Lina guardou: resumo curto e mascarado de uma troca (contrato de GET /me/memory). */
export const memoryItemSchema = z.object({
  id: z.uuid(),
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
