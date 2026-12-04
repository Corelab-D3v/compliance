import type { ReplyKind, ReplyTo, Turn } from "../types";

export const REPLY_AUTHOR: Record<ReplyKind, string> = {
  lina: "Lina",
  pergunta: "Você",
  equipe: "Equipe",
};

/** Âncora de cada balão na conversa: é por ela que a citação rola até a mensagem original. */
export const messageAnchor = ({ interactionId, kind }: ReplyTo) =>
  `${interactionId}:${kind}`;

/**
 * Autor e texto do balão citado, procurado nas trocas da tela. Serve ao envio e à conversa
 * reaberta (a API só guarda id e tipo). Fora da tela (conversa com mais de 100 trocas) → null.
 */
export function quoteOf(turns: Turn[], replyTo: ReplyTo) {
  const turn = turns.find(
    (t) => t.answer?.interactionId === replyTo.interactionId,
  );
  const text =
    replyTo.kind === "pergunta"
      ? turn?.question
      : replyTo.kind === "lina"
        ? turn?.answer?.answer
        : (turn?.teamReply?.text ?? undefined);
  return text ? { author: REPLY_AUTHOR[replyTo.kind], text } : null;
}

/** Citação gravada na API (id + tipo) → a da troca na tela; campos ausentes ou parciais → nada. */
export const replyFromApi = (t: {
  replyToInteractionId?: string | null;
  replyToKind?: ReplyKind | null;
}): ReplyTo | undefined =>
  t.replyToInteractionId && t.replyToKind
    ? { interactionId: t.replyToInteractionId, kind: t.replyToKind }
    : undefined;
