"use client";

import { type FormEvent, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

/** Campo "Digite sua pergunta…" com o botão redondo de enviar. */
export function Composer({
  onSend,
  busy,
  autoFocus,
  onAttach,
  className,
}: {
  onSend: (q: string) => void;
  busy: boolean;
  autoFocus?: boolean;
  /** Liga o clipe: imagem ou PDF que vai para a conversa (a Lina não lê). */
  onAttach?: (file: File) => void;
  className?: string;
}) {
  const [value, setValue] = useState("");
  const ready = value.trim().length >= 3 && !busy;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!ready) return;
    onSend(value);
    setValue("");
  };
  return (
    <form
      onSubmit={submit}
      className={cn(
        "flex items-center gap-2 rounded-full border border-border bg-surface shadow-[0_6px_18px_-14px_var(--ink)] transition-colors focus-within:border-teal py-1.5 pr-1.5 pl-5",
        className,
      )}
    >
      {onAttach ? (
        // O input fica invisível: o foco aparece no clipe
        <label
          title="Anexar imagem ou PDF"
          className="grid size-8 shrink-0 cursor-pointer place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-orange has-[:focus-visible]:outline-offset-2 -ml-2"
        >
          <Icon name="clip" size={19} />
          <span className="sr-only">Anexar imagem ou PDF</span>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Limpa para poder escolher o mesmo arquivo de novo
              e.target.value = "";
              if (file) onAttach(file);
            }}
          />
        </label>
      ) : null}
      <label htmlFor="pergunta" className="sr-only">
        Sua pergunta
      </label>
      <input
        id="pergunta"
        value={value}
        onChange={(e) => setValue(e.target.value.slice(0, 500))}
        placeholder="Digite sua pergunta…"
        autoComplete="off"
        // biome-ignore lint/a11y/noAutofocus: só na página do chat, onde digitar é a ação principal
        autoFocus={autoFocus}
        className="h-10 min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none focus-visible:outline-none placeholder:text-ink-faint"
      />
      <button
        type="submit"
        disabled={!ready}
        aria-label="Enviar pergunta"
        className="grid size-10 shrink-0 place-items-center rounded-full bg-teal-strong text-on-accent transition-[transform,opacity] duration-150 active:scale-95 disabled:cursor-default dark:bg-teal"
      >
        {busy ? (
          <span className="size-4 animate-spin rounded-full border-2 border-on-accent/30 border-t-on-accent" />
        ) : (
          <Icon name="arrowRight" size={18} />
        )}
      </button>
    </form>
  );
}
