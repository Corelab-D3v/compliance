"use client";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { useLinaChat } from "../hooks/use-lina-chat";
import { filesSummary } from "../lib/files-summary";

/** Transparência (LGPD): o que acontece com o arquivo, assim que a pessoa anexa. */
export const FILES_READ_NOTICE =
  "A Lina lê seus arquivos para adiantar a conferência; quem decide é a equipe. Os arquivos e o que foi lido são apagados ao encerrar a conversa.";

/** Arquivos da conversa num resumo de uma linha ("5 arquivos enviados"), que abre a lista. */
export function ConversationFiles() {
  const { files, notice } = useLinaChat();
  const { head, tail } = filesSummary(files);
  const sending = files.some((f) => f.status === "sending");
  // Sempre no DOM: o leitor de tela só anuncia mudança numa região que já existia
  return (
    <div aria-live="polite" className="space-y-1.5 [&:not(:empty)]:mb-2">
      {files.length ? (
        <details className="group/files px-1 text-[12.5px]">
          <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full text-ink-soft pointer-coarse:min-h-11 hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
            {sending ? (
              <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-ink-faint border-t-transparent" />
            ) : (
              <Icon name="clip" size={14} className="shrink-0" />
            )}
            {head}
            {head && tail ? <span aria-hidden>·</span> : null}
            {tail ? <span className="text-danger">{tail}</span> : null}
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
                {f.status === "sending" ? (
                  <span className="mt-0.5 size-3 shrink-0 animate-spin rounded-full border-2 border-ink-faint border-t-transparent" />
                ) : (
                  <Icon
                    name={f.status === "sent" ? "checkCircle" : "alert"}
                    size={14}
                    className={cn(
                      "mt-0.5 shrink-0",
                      f.status === "sent" ? "text-success" : "text-danger",
                    )}
                  />
                )}
                <span className="min-w-0">
                  <span className="block truncate text-ink">{f.name}</span>
                  {f.status === "refused" ? (
                    <span className="block text-danger">
                      Recusado: {f.message}
                    </span>
                  ) : null}
                </span>
                {f.status === "sending" ? (
                  <span className="ml-auto shrink-0 text-ink-faint">
                    enviando…
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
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

/** Encerrar a conversa (sai do histórico local e exclui os arquivos); o aviso de exclusão só com arquivo. */
export function FilesPrivacy() {
  const { files, turns, finish } = useLinaChat();
  const kept = files.some((f) => f.status !== "refused");
  if (!kept && !turns.length) return null;
  return (
    <p className="mt-1.5 text-center text-[11.5px] text-ink-faint">
      {kept ? (
        <>
          <Icon name="shield" size={13} className="mr-1 inline align-[-2px]" />
          Arquivos excluídos ao encerrar a conversa ·{" "}
        </>
      ) : null}
      <button
        type="button"
        onClick={finish}
        className="rounded text-teal-strong underline-offset-2 hover:underline pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center pointer-coarse:px-2"
      >
        {kept ? "Encerrar" : "Encerrar conversa"}
      </button>
    </p>
  );
}
