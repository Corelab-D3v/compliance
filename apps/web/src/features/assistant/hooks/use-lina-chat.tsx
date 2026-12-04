"use client";

import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { withSession } from "@/features/auth/lib/firebase";
import { todayInSaoPaulo } from "@/lib/documents";
import { askStream, StreamUnavailable } from "../lib/ask-stream";
import { endNotice } from "../lib/end-conversation";
import { uploadFailure } from "../lib/files-summary";
import { forgetConversation, rememberConversation } from "../lib/local-history";
import { replyFromApi } from "../lib/reply";
import { mergeTeamReplies } from "../lib/team-reply";
import { askLina } from "../services/ask.action";
import type {
  AskResult,
  Conversation,
  ReplyTo,
  TeamReply,
  Turn,
} from "../types";

/** Arquivo que o visitante enviou na conversa (a Lina lê como dado, para adiantar a conferência; quem decide é a equipe). */
export type SentFile = {
  key: string;
  name: string;
  status: "sending" | "sent" | "refused";
  /** Motivo curto da falha (uploadFailure). */
  message?: string;
  /** Tentar de novo pode dar certo (limite por minuto, rede). */
  retry?: boolean;
};

type LinaChat = {
  turns: Turn[];
  /** `replyTo`: a mensagem que a pergunta cita ("responder a mensagem"). */
  ask: (raw: string, referenceDate?: string, replyTo?: ReplyTo) => boolean;
  /** Encerra a conversa atual (exclui os arquivos na API) e começa outra. */
  reset: () => void;
  /** Como reset, e a conversa sai do histórico local (botão "Encerrar conversa"). */
  finish: () => void;
  open: (c: Conversation) => void;
  /** Junta respostas da equipe nas trocas (upsert por interactionId). */
  applyTeamReplies: (replies: TeamReply[]) => void;
  attach: (file: File) => void;
  /** Reenvia um arquivo que falhou (mesma linha da lista). */
  retryFile: (key: string) => void;
  files: SentFile[];
  /** Aviso do último encerramento; sobrevive ao reset. */
  notice: string | null;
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
  const [files, setFiles] = useState<SentFile[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  // A conversa nasce no navegador na 1ª ação (pergunta ou arquivo): em handler/effect, nunca no render
  const idRef = useRef<string | undefined>(undefined);
  const ensureId = useCallback(() => {
    if (!idRef.current) {
      idRef.current = crypto.randomUUID();
      setConversationId(idRef.current);
      // Histórico do visitante sem login: só o que este navegador criou
      rememberConversation(idRef.current);
    }
    return idRef.current;
  }, []);

  // A data de hoje só existe no navegador; no servidor o campo começa vazio
  useEffect(() => {
    setDate((d) => d || todayInSaoPaulo());
  }, []);

  const ask = useCallback(
    (raw: string, referenceDate?: string, replyTo?: ReplyTo) => {
      const question = raw.trim();
      if (question.length < 2 || busy) return false;
      const ref = referenceDate || date || todayInSaoPaulo();
      const id = crypto.randomUUID();
      setNotice(null);
      setTurns((t) => [
        ...t,
        { id, question, referenceDate: ref, status: "pending", replyTo },
      ]);
      // Fora de startTransition: senão a navegação para o chat espera a resposta chegar
      setBusy(true);
      const patch = (p: Partial<Turn>) =>
        setTurns((t) =>
          t.map((turn) => (turn.id === id ? { ...turn, ...p } : turn)),
        );
      const input = {
        question,
        referenceDate: ref,
        conversationId: ensureId(),
        replyTo,
        language:
          document.documentElement.dataset.lang === "en"
            ? ("en" as const)
            : undefined,
      };
      askStream(input, {
        rewrite: (rewritten) => patch({ rewritten }),
        hits: (hits) => patch({ hits }),
      })
        .then(
          (data): AskResult => ({ ok: true, data }),
          (e: unknown): AskResult | Promise<AskResult> =>
            e instanceof StreamUnavailable
              ? withSession(() => askLina(input))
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
    [busy, date, ensureId],
  );

  // O File fica fora do estado: só para "Tentar de novo"; sai ao encerrar a conversa
  const pendingFiles = useRef(new Map<string, File>());
  const send = useCallback(
    (key: string, file: File) => {
      const patch = (p: Partial<SentFile>) =>
        setFiles((f) => f.map((x) => (x.key === key ? { ...x, ...p } : x)));
      const conversationId = ensureId();
      const body = new FormData();
      body.set("conversationId", conversationId);
      body.set("file", file);
      const failed = (status: number | null, code?: string, msg?: string) => {
        const { reason, retry } = uploadFailure(status, code, msg);
        if (!retry) pendingFiles.current.delete(key);
        patch({ status: "refused", message: reason, retry });
      };
      fetch("/api/lina/attachment", { method: "POST", body })
        .then(async (res) => {
          if (res.ok) {
            pendingFiles.current.delete(key);
            return patch({ status: "sent", message: undefined, retry: false });
          }
          const json = await res.json().catch(() => null);
          failed(res.status, json?.code, json?.message);
        })
        .catch(() => failed(null));
    },
    [ensureId],
  );

  const attach = useCallback(
    (file: File) => {
      const key = crypto.randomUUID();
      setNotice(null);
      pendingFiles.current.set(key, file);
      setFiles((f) => [...f, { key, name: file.name, status: "sending" }]);
      send(key, file);
    },
    [send],
  );

  const retryFile = useCallback(
    (key: string) => {
      const file = pendingFiles.current.get(key);
      if (!file) return;
      setFiles((f) =>
        f.map((x) =>
          x.key === key
            ? { ...x, status: "sending", message: undefined, retry: false }
            : x,
        ),
      );
      send(key, file);
    },
    [send],
  );

  // Encerra na API (exclui os arquivos do visitante) e mostra o aviso; a tela limpa sem esperar
  const end = useCallback(() => {
    const id = idRef.current;
    idRef.current = undefined;
    setConversationId(undefined);
    setFiles([]);
    pendingFiles.current.clear();
    if (!id) return;
    setNotice("Encerrando a conversa…");
    fetch("/api/lina/end", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ conversationId: id }),
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(String(res.status));
        setNotice(endNotice(await res.json()));
      })
      .catch(() =>
        setNotice(
          "Não consegui excluir agora; seus documentos são excluídos automaticamente em até 2 horas.",
        ),
      );
  }, []);

  // "Nova conversa": a anterior continua no histórico deste navegador
  const reset = useCallback(() => {
    end();
    setTurns([]);
  }, [end]);

  // "Encerrar conversa": além de limpar, tira a conversa do histórico deste navegador
  const finish = useCallback(() => {
    if (idRef.current) forgetConversation(idRef.current);
    reset();
  }, [reset]);

  const open = useCallback(
    (c: Conversation) => {
      // Trocar de conversa encerra a atual: os arquivos dela não ficam esperando a faxina
      if (idRef.current !== c.id) end();
      const mapped: Turn[] = c.turns.map((t) => ({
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
        replyTo: replyFromApi(t),
      }));
      setTurns(mergeTeamReplies(mapped, c.teamReplies).turns);
      idRef.current = c.id;
      setConversationId(c.id);
      const last = c.turns.at(-1);
      if (last) setDate(last.referenceDate);
    },
    [end],
  );

  const applyTeamReplies = useCallback((replies: TeamReply[]) => {
    setTurns((t) => mergeTeamReplies(t, replies).turns);
  }, []);

  const value = useMemo(
    () => ({
      turns,
      ask,
      reset,
      finish,
      open,
      applyTeamReplies,
      attach,
      retryFile,
      files,
      notice,
      conversationId,
      busy,
      date,
      setDate,
    }),
    [
      turns,
      ask,
      reset,
      finish,
      open,
      applyTeamReplies,
      attach,
      retryFile,
      files,
      notice,
      conversationId,
      busy,
      date,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLinaChat() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLinaChat precisa do LinaChatProvider");
  return ctx;
}
