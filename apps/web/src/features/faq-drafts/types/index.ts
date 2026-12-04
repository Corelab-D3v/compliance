import { z } from "zod";

export const faqDraftStatusSchema = z.enum([
  "rascunho",
  "aprovado",
  "descartado",
]);

export const faqDraftSchema = z.object({
  id: z.uuid(),
  handoffId: z.uuid().nullable(),
  question: z.string(),
  answer: z.string(),
  status: faqDraftStatusSchema,
  item: z.string().nullable(),
  documentId: z.uuid().nullable(),
  /** Dado pessoal óbvio achado pela API: precisa sair antes de aprovar. */
  personalData: z.array(
    z.object({
      kind: z.enum(["cpf", "e-mail", "telefone", "nome"]),
      match: z.string(),
    }),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const faqDraftListSchema = z.object({ data: z.array(faqDraftSchema) });

export const publishResultSchema = z.object({
  document: z.object({ id: z.uuid(), version: z.string() }),
  drafts: z.array(faqDraftSchema),
});

/** O que a pessoa edita num rascunho (mesmos limites da API). */
export const draftTextSchema = z.object({
  question: z.string().trim().min(3).max(300),
  answer: z.string().trim().min(3).max(5000),
});

export type FaqDraft = z.infer<typeof faqDraftSchema>;
export type FaqDraftStatus = z.infer<typeof faqDraftStatusSchema>;
export type DraftText = z.infer<typeof draftTextSchema>;
/** FAQ oficial vigente: versão e último item, para prever a próxima versão. */
export type FaqInfo = { version: string; lastItem: string } | null;
