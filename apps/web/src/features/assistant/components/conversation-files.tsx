"use client";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { useLinaChat } from "../hooks/use-lina-chat";

/** Arquivos enviados na conversa, com o estado de cada um, e o aviso do último encerramento. */
export function ConversationFiles() {
  const { files, notice } = useLinaChat();
  // Sempre no DOM: o leitor de tela só anuncia mudança numa região que já existia
  return (
    <div aria-live="polite" className="space-y-1.5 [&:not(:empty)]:mb-2">
      {files.length ? (
        <ul aria-label="Arquivos enviados" className="flex flex-wrap gap-1.5">
          {files.map((f) => (
            <li
              key={f.key}
              className={cn(
                "inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[12.5px] text-ink",
                f.status === "refused" && "border-danger/40",
              )}
            >
              {f.status === "sending" ? (
                <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-ink-faint border-t-transparent" />
              ) : (
                <Icon
                  name={f.status === "sent" ? "checkCircle" : "alert"}
                  size={14}
                  className={cn(
                    "shrink-0",
                    f.status === "sent" ? "text-success" : "text-danger",
                  )}
                />
              )}
              <span className="truncate">{f.name}</span>
              <span
                className={cn(
                  "shrink-0",
                  f.status === "refused" ? "text-danger" : "text-ink-soft",
                )}
              >
                {f.status === "sending"
                  ? "enviando…"
                  : f.status === "sent"
                    ? "enviado"
                    : `recusado: ${f.message}`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {notice ? (
        <p className="flex items-center gap-1.5 text-[12.5px] text-ink">
          <Icon name="shield" size={14} className="shrink-0 text-success" />
          {notice}
        </p>
      ) : null}
    </div>
  );
}

/** Texto fixo perto do clipe e o botão de encerrar (exclui os documentos na hora). */
export function FilesPrivacy() {
  const { files, turns, finish } = useLinaChat();
  return (
    <p className="mt-1 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-[11.5px] text-ink-soft">
      <Icon name="shield" size={14} />
      Ao finalizar a conversa, excluímos seus documentos por sua segurança.
      {turns.length || files.length ? (
        <button
          type="button"
          onClick={finish}
          className="rounded text-teal-strong underline underline-offset-2 hover:text-ink dark:text-teal"
        >
          Encerrar conversa
        </button>
      ) : null}
    </p>
  );
}
