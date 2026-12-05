import { z } from "zod";

// Mesmo vocabulário do perguntas-gabarito.json do kit, para a avaliação comparar direto.
export const answerActionSchema = z.enum([
  "responder",
  "abster_e_encaminhar",
  "manter_fontes",
  // Cumprimento/agradecimento: texto pronto da Lina, sem regra, sem fonte e sem encaminhamento
  "conversar",
]);

// "Responder a mensagem": qual balão de uma troca anterior a pessoa citou
export const replyKindSchema = z.enum(["lina", "pergunta", "equipe"]);
export const replyToSchema = z.object({
  interactionId: z.uuid(),
  kind: replyKindSchema,
});

export const askInputSchema = z.object({
  question: z
    .string()
    .trim()
    // 2: "oi" já é conversa (a Lina responde sem regra)
    .min(2, "Escreva a pergunta.")
    .max(500, "Use no máximo 500 caracteres."),
  // A regra que vale depende da data (o regulamento muda de versão). Vazio = hoje, decidido pelo assistente.
  referenceDate: z.preprocess(
    (v) => v || undefined,
    z.iso.date("Informe uma data válida.").optional(),
  ),
  // Id da conversa: o navegador cria ao abrir o chat (crypto.randomUUID). Vazio = o assistente cria.
  conversationId: z.preprocess((v) => v || undefined, z.uuid().optional()),
  // Só o id e o tipo: o texto citado o assistente lê na API (e ignora se não for desta conversa)
  replyTo: replyToSchema.optional(),
  language: z.enum(["pt", "en"]).optional(),
});

export const sourceSchema = z.object({
  document: z.string(),
  version: z.string(),
  item: z.string(),
  excerpt: z.string(),
});

// Só com o ensemble ligado: quantos modelos concordaram e o que cada um citou (nunca o texto deles)
export const consensusSchema = z.object({
  agreed: z.number().int(),
  total: z.number().int(),
  members: z.array(
    z.object({
      model: z.string(),
      // null: o membro não votou (falhou ou foi reprovado pelas garantias)
      action: answerActionSchema.nullable(),
      items: z.array(z.object({ document: z.string(), item: z.string() })),
    }),
  ),
});

export const answerSchema = z.object({
  action: answerActionSchema,
  answer: z.string(),
  sources: z.array(sourceSchema),
  conversationId: z.uuid(),
  // Id da resposta gravada na API: é por ele que o navegador pede o áudio (GET /api/speech).
  // nullish: assistente antigo ainda não manda.
  interactionId: z.uuid().nullish(),
  // Pergunta completa que o assistente usou, quando reescreveu uma de continuação.
  rewrittenQuestion: z.string().nullish(),
  consensus: consensusSchema.optional(),
});

export const hitSchema = sourceSchema.extend({
  label: z.string(),
  score: z.number(),
});

export const streamEventSchema = z.discriminatedUnion("event", [
  z.object({
    event: z.literal("rewrite"),
    data: z.object({ rewrittenQuestion: z.string() }),
  }),
  z.object({
    event: z.literal("retrieval"),
    data: z.object({ hits: z.array(hitSchema) }),
  }),
  z.object({ event: z.literal("answer"), data: answerSchema }),
  z.object({
    event: z.literal("error"),
    data: z.object({ message: z.string() }),
  }),
]);

// O navegador só manda o id da resposta, nunca texto: a Lina só lê o que ela mesma respondeu.
// A voz também é só a chave do enum; o assistente traduz para o id do Magpie.
export const VOICES = [
  { id: "isabela", label: "Isabela" },
  { id: "diego", label: "Diego" },
] as const;
export const voiceSchema = z.enum(["isabela", "diego"]);

export const speechQuerySchema = z.strictObject({
  interactionId: z.uuid(),
  voz: voiceSchema.optional(),
});

export type Hit = z.infer<typeof hitSchema>;
export type ReplyKind = z.infer<typeof replyKindSchema>;
export type ReplyTo = z.infer<typeof replyToSchema>;
export type AnswerAction = z.infer<typeof answerActionSchema>;
export type AskInput = z.infer<typeof askInputSchema>;
export type Source = z.infer<typeof sourceSchema>;
export type Answer = z.infer<typeof answerSchema>;
export type Consensus = z.infer<typeof consensusSchema>;

export type AskResult =
  | { ok: true; data: Answer }
  | { ok: false; message: string; login?: true };

/** Uma troca na tela: a pergunta, a data usada e o que voltou. */
export type Turn = {
  id: string;
  question: string;
  referenceDate: string;
  status: "pending" | "done" | "error";
  answer?: Answer;
  error?: string;
  rewritten?: string;
  hits?: Hit[];
  /** Encaminhamento desta troca (fila da equipe), quando houver. */
  teamReply?: TeamReply;
  /** Mensagem que esta pergunta citou ("responder a mensagem"). */
  replyTo?: ReplyTo;
};

export const conversationSummarySchema = z.object({
  id: z.uuid(),
  startedAt: z.string(),
  lastAt: z.string(),
  turns: z.number().int(),
  firstQuestion: z.string(),
  clientIp: z.string().nullable(),
});

export const conversationListSchema = z.object({
  data: z.array(conversationSummarySchema),
  meta: z.object({
    total: z.number(),
    page: z.number(),
    totalPages: z.number(),
  }),
});

export const interactionSchema = z.object({
  id: z.uuid(),
  question: z.string(),
  referenceDate: z.string(),
  action: answerActionSchema,
  answer: z.string(),
  sources: z.array(sourceSchema),
  conversationId: z.uuid().nullable(),
  rewrittenQuestion: z.string().nullable(),
  // nullish: API antiga ainda não manda
  replyToInteractionId: z.uuid().nullish(),
  replyToKind: replyKindSchema.nullish(),
  createdAt: z.string(),
});

// Decisão de cadastro que a equipe registra ao resolver um encaminhamento (API `handoffs.decision`)
export const handoffDecisionSchema = z.enum([
  "aprovado",
  "complementacao",
  "recusado",
]);

// Encaminhamento de uma troca: aberto = aguardando_equipe sem texto; resolvido = respondida com o texto
export const teamReplySchema = z.object({
  type: z.literal("equipe"),
  interactionId: z.uuid(),
  status: z.enum(["aguardando_equipe", "respondida"]),
  text: z.string().nullable(),
  // nullish: API antiga ainda não manda; desconhecida vira null
  decision: handoffDecisionSchema.nullish().catch(null),
  resolvedAt: z.string().nullable(),
  updatedAt: z.string(),
});

// GET /conversation/:id/team-reply: só o que mudou desde `since`; `checkedAt` vira o próximo `since`
export const teamRepliesSchema = z.object({
  checkedAt: z.string(),
  waiting: z.number().int(),
  data: z.array(teamReplySchema),
});

export const teamReplyQuerySchema = z.strictObject({
  conversationId: z.uuid(),
  since: z.iso.datetime({ offset: true }).optional(),
});

export const conversationSchema = z.object({
  id: z.uuid(),
  startedAt: z.string(),
  lastAt: z.string(),
  turns: z.array(interactionSchema),
  // default: API antiga ainda não manda
  teamReplies: z.array(teamReplySchema).default([]),
});

export type TeamReply = z.infer<typeof teamReplySchema>;
export type HandoffDecision = z.infer<typeof handoffDecisionSchema>;
export type TeamReplies = z.infer<typeof teamRepliesSchema>;

export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export type ConversationList = z.infer<typeof conversationListSchema>;
export type Conversation = z.infer<typeof conversationSchema>;

export const corpusDocSchema = z.object({
  filename: z.string(),
  title: z.string(),
  version: z.string(),
  validFrom: z.string(),
  validTo: z.string().nullable(),
  text: z.string(),
});
export const corpusSchema = z.object({ data: z.array(corpusDocSchema) });
export type CorpusDoc = z.infer<typeof corpusDocSchema>;

// Arquivos do visitante na conversa (POST /api/lina/attachment e /api/lina/end)
export const endConversationSchema = z.object({
  deleted: z.number().int(),
  keptForHandoff: z.number().int(),
  pending: z.number().int(),
  // Nomes para o aviso; API antiga não manda (cai no texto por contagem)
  deletedFiles: z.array(z.string()).default([]),
  keptFiles: z.array(z.string()).default([]),
});
export type EndConversation = z.infer<typeof endConversationSchema>;
