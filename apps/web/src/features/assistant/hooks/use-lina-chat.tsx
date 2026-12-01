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
import {
  endVisitorConversation,
  uploadVisitorFile,
} from "../services/files.action";
import type { AskResult, ChatFile, Conversation, Turn } from "../types";

export const MAX_FILES = 5;
const ACCEPT: Record<string, number> = {
  "image/png": 5,
  "image/jpeg": 5,
  "image/webp": 5,
  "application/pdf": 10,
};

function precheck(f: File): string | undefined {
  const mb = ACCEPT[f.type];
  if (!mb) return "Use PNG, JPG, WebP ou PDF.";
  if (f.size > mb * 1024 * 1024) return `Passa de ${mb} MB.`;
}

type LinaChat = {
  turns: Turn[];
  ask: (raw: string, referenceDate?: string) => boolean;
  reset: () => void;
  open: (c: Conversation) => void;
  conversationId?: string;
  busy: boolean;
  files: ChatFile[];
  attach: (list: File[]) => void;
  dismissFile: (key: string) => void;
  end: () => Promise<void>;
  ending: boolean;
  notice: string | null;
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
  const [files, setFiles] = useState<ChatFile[]>([]);
  const [ending, setEnding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  // A data de hoje só existe no navegador; no servidor o campo começa vazio
  useEffect(() => {
    setDate((d) => d || todayInSaoPaulo());
  }, []);

  const ask = useCallback(
    (raw: string, referenceDate?: string) => {
      const question = raw.trim();
      if (question.length < 3 || busy) return false;
      setNotice(null);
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
    setFiles([]);
    setNotice(null);
  }, []);

  const attach = useCallback(
    async (list: File[]) => {
      if (!conversationId || list.length === 0) return;
      const patch = (key: string, p: Partial<ChatFile>) =>
        setFiles((fs) => fs.map((f) => (f.key === key ? { ...f, ...p } : f)));
      const used = files.filter((f) => f.status !== "error").length;
      const queue = list.map((file, i) => {
        const problem =
          used + i >= MAX_FILES
            ? `Limite de ${MAX_FILES} arquivos por conversa.`
            : precheck(file);
        const item: ChatFile = {
          key: crypto.randomUUID(),
          name: file.name,
          size: file.size,
          mime: file.type,
          status: problem ? "error" : "uploading",
          message: problem,
        };
        return { file, item };
      });
      setFiles((fs) => [...fs, ...queue.map((q) => q.item)]);
      for (const { file, item } of queue) {
        if (item.status === "error") continue;
        const fd = new FormData();
        fd.set("conversationId", conversationId);
        fd.set("file", file);
        const res = await uploadVisitorFile(fd).catch(() => ({
          ok: false as const,
          message: "Não consegui enviar agora.",
        }));
        patch(
          item.key,
          res.ok
            ? { status: "saved" }
            : { status: "error", message: res.message },
        );
      }
    },
    [conversationId, files],
  );

  const dismissFile = useCallback((key: string) => {
    setFiles((fs) => fs.filter((f) => f.key !== key));
  }, []);

  const end = useCallback(async () => {
    if (!conversationId) return;
    setEnding(true);
    const res = await endVisitorConversation(conversationId).catch(() => ({
      ok: false as const,
      message: "Não consegui encerrar agora.",
    }));
    setEnding(false);
    if (!res.ok) {
      setNotice(res.message);
      return;
    }
    reset();
    const n = (x: number) => (x === 1 ? "1 arquivo" : `${x} arquivos`);
    setNotice(
      res.keptForHandoff > 0
        ? `Conversa encerrada. ${n(res.keptForHandoff)} ficam com a equipe até o encaminhamento ser resolvido.`
        : res.deleted > 0
          ? `Conversa encerrada. ${n(res.deleted)} apagados.`
          : "Conversa encerrada.",
    );
  }, [conversationId, reset]);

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
    setFiles([]);
    setNotice(null);
    const last = c.turns.at(-1);
    if (last) setDate(last.referenceDate);
  }, []);

  const value = useMemo(
    () => ({
      turns,
      ask,
      reset,
      open,
      conversationId,
      busy,
      date,
      setDate,
      files,
      attach,
      dismissFile,
      end,
      ending,
      notice,
    }),
    [
      turns,
      ask,
      reset,
      open,
      conversationId,
      busy,
      date,
      files,
      attach,
      dismissFile,
      end,
      ending,
      notice,
    ],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useLinaChat() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useLinaChat precisa do LinaChatProvider");
  return ctx;
}
