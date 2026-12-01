"use client";

import { type FormEvent, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

/** Campo "Digite sua pergunta…" com o botão redondo de enviar. */
export function Composer({
  onSend,
  busy,
  autoFocus,
  onAttach,
  attachHint,
  className,
}: {
  onSend: (q: string) => void;
  busy: boolean;
  autoFocus?: boolean;
  onAttach?: (files: File[]) => void;
  attachHint?: string;
  className?: string;
}) {
  const [value, setValue] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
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
        "flex items-center gap-2 rounded-full border border-border bg-surface shadow-[0_6px_18px_-14px_var(--ink)] transition-colors focus-within:border-teal py-1.5 pr-1.5",
        onAttach ? "pl-1.5" : "pl-5",
        className,
      )}
    >
      {onAttach ? (
        <>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={Boolean(attachHint)}
            aria-label="Anexar imagem ou PDF"
            title={attachHint ?? "Anexar imagem ou PDF (até 5 por conversa)"}
            className="grid size-10 shrink-0 place-items-center rounded-full text-ink-soft transition-[color,background-color,transform] duration-150 hover:bg-surface-2 hover:text-ink active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-transparent"
          >
            <Icon name="clip" size={19} />
          </button>
          <input
            ref={fileRef}
            type="file"
            multiple
            accept="image/png,image/jpeg,image/webp,application/pdf"
            className="sr-only"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              onAttach(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </>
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
        className="grid size-10 shrink-0 place-items-center rounded-full bg-teal-strong text-on-accent transition-[transform,opacity] duration-150 active:scale-95 disabled:cursor-default"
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
