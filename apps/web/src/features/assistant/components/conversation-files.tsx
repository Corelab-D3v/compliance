"use client";

import { useEffect, useReducer, useState } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { useLinaChat } from "../hooks/use-lina-chat";
import {
  endConfirmText,
  endDialogStep,
  hasOpenHandoff,
  shortList,
} from "../lib/end-conversation";
import { filesSummary } from "../lib/files-summary";

/** Transparência (LGPD): o que acontece com o arquivo, assim que a pessoa anexa. */
export const FILES_READ_NOTICE =
  "A Lina lê seus arquivos para adiantar a conferência; quem decide é a equipe. Os arquivos e o que foi lido são apagados ao encerrar a conversa.";

type FileStatus = "sending" | "sent" | "refused";

/**
 * Anel parado enquanto envia; ao ser lido, o anel fecha e o ✓ se desenha (transição de CSS: só anima
 * na troca de estado, então um arquivo que já chega lido aparece pronto). Recusado: ⚠ discreto.
 */
function FileMark({
  status,
  className = "mt-0.5",
}: {
  status: FileStatus;
  className?: string;
}) {
  if (status === "refused")
    return (
      <Icon
        name="alert"
        size={14}
        className={cn("fade-up shrink-0 text-orange", className)}
      />
    );
  const sent = status === "sent";
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={cn(
        "shrink-0 -rotate-90 transition-colors duration-200",
        className,
        sent ? "text-success" : "text-ink-faint",
      )}
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        pathLength={1}
        className="file-ring"
        style={{ strokeDashoffset: sent ? 0 : 0.7 }}
      />
      <path
        d="M8 12.3l2.8 2.7L16 9.5"
        pathLength={1}
        transform="rotate(90 12 12)"
        className="file-check"
        style={{ strokeDashoffset: sent ? 0 : 1 }}
      />
    </svg>
  );
}

/** Arquivos da conversa num resumo de uma linha ("5 arquivos enviados"), que abre a lista. */
export function ConversationFiles() {
  const { files, notice, retryFile } = useLinaChat();
  const { head, tail } = filesSummary(files);
  const sending = files.some((f) => f.status === "sending");
  const lastFailed = files.findLast((f) => f.status === "refused");
  // Sempre no DOM: o leitor de tela só anuncia mudança numa região que já existia
  return (
    <div aria-live="polite" className="space-y-1.5 [&:not(:empty)]:mb-2">
      {files.length ? (
        <details className="group/files px-1 text-[12.5px]">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full text-ink-soft pointer-coarse:min-h-11 hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            <FileMark
              status={
                sending
                  ? "sending"
                  : files.some((f) => f.status === "sent")
                    ? "sent"
                    : "refused"
              }
              className=""
            />
            {head}
            {head && tail ? <span aria-hidden>·</span> : null}
            {tail ? (
              <span className="font-medium text-orange">{tail}</span>
            ) : null}
            <Icon
              name="chevronDown"
              size={14}
              className="transition-transform duration-200 ease-out group-open/files:rotate-180"
            />
          </summary>
          <ul
            aria-label="Arquivos enviados"
            className="mt-1.5 space-y-1 border-border border-l-2 pl-3"
          >
            {files.map((f) => (
              <li key={f.key} className="flex min-w-0 items-start gap-1.5">
                <FileMark status={f.status} />
                <span className="min-w-0">
                  <span className="block truncate text-ink">{f.name}</span>
                  {f.status === "refused" ? (
                    <span className="block text-orange">
                      {`Não foi enviado: ${f.message}`}
                    </span>
                  ) : null}
                </span>
                {f.status === "sending" ? (
                  <span className="ml-auto shrink-0 text-ink-faint">
                    enviando…
                  </span>
                ) : f.status === "refused" && f.retry ? (
                  <button
                    type="button"
                    onClick={() => retryFile(f.key)}
                    className="ml-auto shrink-0 rounded font-medium text-teal-strong underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2"
                  >
                    Tentar de novo
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {/* O <details> fechado não é lido: a falha mais recente é anunciada aqui */}
      <p className="sr-only" role="status">
        {lastFailed
          ? `${lastFailed.name} não foi enviado: ${lastFailed.message}`
          : ""}
      </p>
      {files.some((f) => f.status !== "refused") ? (
        <p className="flex items-start gap-1.5 px-1 text-[12px] text-ink-soft">
          <Icon name="eye" size={14} className="mt-px shrink-0" />
          {FILES_READ_NOTICE}
        </p>
      ) : null}
      {notice ? (
        <p className="flex items-center gap-1.5 px-1 text-[12.5px] text-ink">
          <Icon name="shield" size={14} className="shrink-0 text-success" />
          {notice}
        </p>
      ) : null}
    </div>
  );
}

/** Login só muda o texto do modal (com login a conversa continua em Minha conta). */
function useSignedIn() {
  const [signedIn, setSignedIn] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/session")
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => alive && setSignedIn(Boolean(u)))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  return signedIn;
}

/** "Encerrar" com confirmação: só depois de confirmar chama `onFinish` (uma vez). */
export function EndConversation({
  label,
  files,
  openHandoff,
  signedIn,
  onFinish,
}: {
  label: string;
  /** Nomes dos arquivos que a Lina recebeu (os recusados não contam). */
  files: string[];
  openHandoff: boolean;
  signedIn: boolean;
  onFinish: () => void;
}) {
  const [state, dispatch] = useReducer(endDialogStep, "closed");
  useEffect(() => {
    if (state !== "confirmed") return;
    onFinish();
    // O botão de origem some com a conversa: o foco vai para o campo da pergunta
    requestAnimationFrame(() => document.getElementById("pergunta")?.focus());
  }, [state, onFinish]);
  return (
    <>
      <button
        type="button"
        onClick={() => dispatch("open")}
        aria-haspopup="dialog"
        className="rounded text-teal-strong underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2"
      >
        {label}
      </button>
      <ConfirmDialog
        open={state === "open"}
        title="Encerrar conversa?"
        confirmLabel="Encerrar"
        onConfirm={() => dispatch("confirm")}
        onClose={() => dispatch("cancel")}
      >
        {endConfirmText(files.length, openHandoff, signedIn).map((p, i) => (
          <p key={p}>
            {p}
            {i === 0 && files.length ? (
              <span className="mt-1.5 block break-words text-[13px] text-ink">
                {shortList(files)}
              </span>
            ) : null}
          </p>
        ))}
      </ConfirmDialog>
    </>
  );
}

/** Encerrar a conversa (sai do histórico local e exclui os arquivos); o aviso de exclusão só com arquivo. */
export function FilesPrivacy() {
  const { files, turns, finish } = useLinaChat();
  const signedIn = useSignedIn();
  const kept = files.filter((f) => f.status !== "refused");
  if (!kept.length && !turns.length) return null;
  // <div>, não <p>: o <dialog> do modal não pode ficar dentro de parágrafo
  return (
    <div className="mt-1.5 text-center text-[11.5px] text-ink-faint">
      {kept.length ? (
        <>
          <Icon name="shield" size={13} className="mr-1 inline align-[-2px]" />
          Arquivos excluídos ao encerrar a conversa ·{" "}
        </>
      ) : null}
      <EndConversation
        label={kept.length ? "Encerrar" : "Encerrar conversa"}
        files={kept.map((f) => f.name)}
        openHandoff={hasOpenHandoff(turns)}
        signedIn={signedIn}
        onFinish={finish}
      />
    </div>
  );
}
