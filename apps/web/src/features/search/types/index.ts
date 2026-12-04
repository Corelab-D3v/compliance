import { z } from "zod";
import { answerActionSchema } from "@/features/assistant/types";

export const searchKindSchema = z.enum([
  "handoff",
  "interaction",
  "incident",
  "document",
]);

/** Só o que a paleta mostra: nunca o registro cru da API (nada de IP completo). */
export const searchHitSchema = z.object({
  id: z.string(),
  title: z.string(),
  detail: z.string(),
  meta: z.string(),
  href: z.string(),
  badge: z
    .object({
      label: z.string(),
      tone: z.enum(["green", "orange", "blue", "gray", "purple"]),
    })
    .optional(),
  action: answerActionSchema.optional(),
});

export const searchGroupSchema = z.object({
  kind: searchKindSchema,
  label: z.string(),
  hits: z.array(searchHitSchema),
  /** Quantos bateram ao todo (a lista mostra no máximo MAX_PER_GROUP). */
  total: z.number(),
  /** A lista não respondeu: o grupo vem vazio e a paleta avisa. */
  failed: z.boolean(),
});

export const searchQuerySchema = z.string().trim().min(2).max(100);

export type SearchKind = z.infer<typeof searchKindSchema>;
export type SearchHit = z.infer<typeof searchHitSchema>;
export type SearchGroup = z.infer<typeof searchGroupSchema>;

export const MAX_PER_GROUP = 8;
/** Quantos resultados a busca pede à API por lista (folga sobre MAX_PER_GROUP para ordenar). */
export const SEARCH_LIMIT = 20;
