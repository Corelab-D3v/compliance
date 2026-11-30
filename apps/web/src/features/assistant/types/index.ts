import { z } from "zod";

// Mesmo vocabulário do perguntas-gabarito.json do kit, para a avaliação comparar direto.
export const answerActionSchema = z.enum([
  "responder",
  "abster_e_encaminhar",
  "manter_fontes",
]);

export const askInputSchema = z.object({
  question: z
    .string()
    .trim()
    .min(3, "Escreva a pergunta.")
    .max(500, "Use no máximo 500 caracteres."),
  // A regra que vale depende da data (o regulamento muda de versão). Vazio = hoje, decidido pelo assistente.
  referenceDate: z.preprocess(
    (v) => v || undefined,
    z.iso.date("Informe uma data válida.").optional(),
  ),
  // Id da conversa em andamento (vem da última resposta). Vazio = conversa nova.
  conversationId: z.preprocess((v) => v || undefined, z.uuid().optional()),
});

export const sourceSchema = z.object({
  document: z.string(),
  version: z.string(),
  item: z.string(),
  excerpt: z.string(),
});

export const answerSchema = z.object({
  action: answerActionSchema,
  answer: z.string(),
  sources: z.array(sourceSchema),
  conversationId: z.uuid(),
  // Pergunta completa que o assistente usou, quando reescreveu uma de continuação.
  rewrittenQuestion: z.string().nullish(),
});

export type AnswerAction = z.infer<typeof answerActionSchema>;
export type AskInput = z.infer<typeof askInputSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Answer = z.infer<typeof answerSchema>;

export type AskResult =
  | { ok: true; data: Answer }
  | { ok: false; message: string };

/** Uma troca na tela: a pergunta, a data usada e o que voltou. */
export type Turn = {
  id: string;
  question: string;
  referenceDate: string;
  status: "pending" | "done" | "error";
  answer?: Answer;
  error?: string;
};
