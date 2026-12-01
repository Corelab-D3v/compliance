"use client";

import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { MAX_FILES } from "../hooks/use-lina-chat";
import type { ChatFile } from "../types";

const size = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

const kind = (f: ChatFile) => {
  if (f.mime === "application/pdf") return "PDF";
  if (f.mime.startsWith("image/")) return "IMG";
  return (f.name.split(".").at(-1) ?? "?").slice(0, 4).toUpperCase();
};

export function ChatFiles({
  files,
  onDismiss,
  onEnd,
  ending,
}: {
  files: ChatFile[];
  onDismiss: (key: string) => void;
  onEnd: () => void;
  ending: boolean;
}) {
  if (files.length === 0) return null;
  const saved = files.filter((f) => f.status === "saved").length;
  const sending = files.some((f) => f.status === "uploading");
  return (
    <div className="animate-rise mb-2.5 rounded-[18px] border border-border bg-surface-2/60 p-2.5">
      <ul className="flex flex-wrap gap-2" aria-label="Arquivos anexados">
        {files.map((f) => (
          <li
            key={f.key}
            className={cn(
              "flex w-full max-w-[320px] items-center gap-2.5 sm:w-auto rounded-[12px] border bg-surface py-1.5 pr-2 pl-1.5",
              f.status === "error" ? "border-danger/40" : "border-border",
            )}
          >
            <span
              className={cn(
                "grid h-8 w-8 shrink-0 place-items-center rounded-[8px] font-semibold text-[9.5px] tracking-wide",
                kind(f) === "PDF"
                  ? "bg-pill-orange text-pill-orange-ink"
                  : kind(f) === "IMG"
                    ? "bg-pill-blue text-pill-blue-ink"
                    : "bg-surface-2 text-ink-soft",
              )}
              aria-hidden="true"
            >
              {kind(f)}
            </span>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-[12.5px] text-ink">
                {f.name}
              </span>
              <span
                className={cn(
                  "block text-[11.5px]",
                  f.status === "error"
                    ? "line-clamp-2 text-danger"
                    : "truncate text-ink-soft",
                )}
              >
                {f.status === "uploading"
                  ? "Verificando o arquivo…"
                  : f.status === "error"
                    ? f.message
                    : `${size(f.size)} · guardado`}
              </span>
            </span>
            {f.status === "uploading" ? (
              <span
                className="size-4 shrink-0 animate-spin rounded-full border-2 border-teal/25 border-t-teal"
                role="status"
                aria-label="Enviando"
              />
            ) : f.status === "saved" ? (
              <Icon
                name="checkCircle"
                size={17}
                className="shrink-0 text-teal"
              />
            ) : (
              <button
                type="button"
                onClick={() => onDismiss(f.key)}
                aria-label={`Remover ${f.name} da lista`}
                className="grid size-6 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-surface-2 hover:text-ink"
              >
                <Icon name="close" size={13} />
              </button>
            )}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-1">
        <p className="flex items-center gap-1.5 text-[11.5px] text-ink-soft">
          <Icon name="shield" size={13} className="shrink-0" />A Lina não lê os
          arquivos. Eles ficam para a equipe, se a conversa for encaminhada ·{" "}
          {saved}/{MAX_FILES}
        </p>
        {saved > 0 ? (
          <button
            type="button"
            onClick={onEnd}
            disabled={ending || sending}
            className="text-[12px] text-ink-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50"
          >
            {ending ? "Encerrando…" : "Encerrar e apagar arquivos"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
