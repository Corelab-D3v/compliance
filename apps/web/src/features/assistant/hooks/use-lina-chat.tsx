"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { todayInSaoPaulo } from "@/lib/documents";
import { askStream, StreamUnavailable } from "../lib/ask-stream";
import { askLina } from "../services/ask.action";
import type { AskResult, Conversation, Turn } from "../types";

type LinaChat = {
  turns: Turn[];
  ask: (raw: string, referenceDate?: string) => boolean;
  reset: () => void;
  open: (c: Conversation) => void;
  conversationId?: string;
  busy: boolean;
  date: string;
  setDate: (d: string) => void;
};

const Ctx = createContext<LinaChat | null>(null);

/** Uma conversa só para o app inteiro: a prévia do início e a página do chat mostram a mesma. */
export function LinaChatProvider({ children }: { children: ReactNode }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [conversationId, setConversationId] = useState<string>();
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);

  // A data de hoje só existe no navegador; no servidor o campo começa vazio
  useEffect(() => {
    setDate((d) => d || todayInSaoPaulo());
  }, []);

  const ask = useCallback(
    (raw: string, referenceDate?: string) => {
      const question = raw.trim();
      if (question.length < 3 || busy) return false;
      const ref = referenceDate || date || todayInSaoPaulo();
      const id = crypto.randomUUID();
      setTurns((t) => [
        ...t,
        { id, question, referenceDate: ref, status: "pending" },
      ]);
      // Fora de startTransition: senão a navegação para o chat espera a resposta chegar
      setBusy(true);
      const patch = (p: Partial<Turn>) =>
        setTurns((t) =>
          t.map((turn) => (turn.id === id ? { ...turn, ...p } : turn)),
        );
      const input = { question, referenceDate: ref, conversationId };
      askStream(input, {
        rewrite: (rewritten) => patch({ rewritten }),
        hits: (hits) => patch({ hits }),
      })
        .then(
          (data): AskResult => ({ ok: true, data }),
          (e: unknown): AskResult | Promise<AskResult> =>
            e instanceof StreamUnavailable
              ? askLina(input)
              : {
                  ok: false,
                  message:
                    e instanceof Error
                      ? e.message
                      : "Não consegui responder agora.",
                },
        )
        .then((res) => {
          patch(
            res.ok
              ? { status: "done", answer: res.data }
              : { status: "error", error: res.message },
          );
          if (res.ok) setConversationId(res.data.conversationId);
        })
        .catch(() => {
          setTurns((t) =>
            t.map((turn) =>
              turn.id === id
                ? {
                    ...turn,
                    status: "error",
                    error: "Não consegui falar com a Lina agora.",
                  }
                : turn,
            ),
          );
        })
        .finally(() => setBusy(false));
      return true;
    },
    [busy, conversationId, date],
  );

  const reset = useCallback(() => {
    setTurns([]);
    setConversationId(undefined);
  }, []);

  const open = useCallback((c: Conversation) => {
    setTurns(
      c.turns.map((t) => ({
        id: t.id,
        question: t.question,
        referenceDate: t.referenceDate,
        status: "done",
        answer: {
          action: t.action,
          answer: t.answer,
          sources: t.sources,
          conversationId: c.id,
          interactionId: t.id,
          rewrittenQuestion: t.rewrittenQuestion,
        },
      })),
    );
    setConversationId(c.id);
    const last = c.turns.at(-1);
    if (last) setDate(last.referenceDate);
  }, []);

  const value = useMemo(
    () => ({ turns, ask, reset, open, conversationId, busy, date, setDate }),
    [turns, ask, reset, open, conversationId, busy, date],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLinaChat() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLinaChat precisa do LinaChatProvider");
  return ctx;
}
