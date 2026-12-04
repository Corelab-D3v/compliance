"use client";

import {
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { COMPOSER_QUOTE_ID, ComposerQuote, type Quote } from "./reply-quote";

function Attach({ onAttach }: { onAttach: (file: File) => void }) {
  return (
    <label
      title="Anexar imagem ou PDF"
      className="grid size-9 shrink-0 cursor-pointer place-items-center pointer-coarse:size-11 rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-teal has-[:focus-visible]:outline-offset-2"
    >
      <Icon name="clip" size={18} />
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
  );
}

function Send({ ready, busy }: { ready: boolean; busy: boolean }) {
  return (
    <button
      type="submit"
      disabled={!ready}
      aria-label="Enviar pergunta"
      className="grid size-9 shrink-0 place-items-center rounded-full bg-teal pointer-coarse:size-11 text-on-accent transition-[scale,opacity] duration-150 active:scale-95 disabled:cursor-default disabled:opacity-35"
    >
      {busy ? (
        <span className="size-4 animate-spin rounded-full border-2 border-on-accent/30 border-t-on-accent" />
      ) : (
        <Icon name="arrowUpRight" size={18} />
      )}
    </button>
  );
}

export function Composer({
  onSend,
  busy,
  autoFocus,
  onAttach,
  tools,
  typed,
  reply,
  placeholder = "Digite sua pergunta…",
  className,
}: {
  /** Respondendo a uma mensagem: o bloco da citação aparece acima do campo (X ou Esc cancela). */
  reply?: { quote: Quote | null; onCancel: () => void };
  placeholder?: string;
  onSend: (q: string) => void;
  busy: boolean;
  autoFocus?: boolean;
  /** Liga o clipe: imagem ou PDF que vai para a conversa (a Lina lê como dado; a equipe confere). */
  onAttach?: (file: File) => void;
  tools?: ReactNode;
  typed?: string;
  className?: string;
}) {
  const [value, setValue] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  const cancelReply = () => {
    reply?.onCancel();
    field.current?.focus();
  };
  useEffect(() => {
    if (typed !== undefined) setValue(typed);
  }, [typed]);
  const ready = value.trim().length >= 3 && !busy;
  const send = () => {
    if (!ready) return;
    onSend(value);
    setValue("");
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    send();
  };

  if (tools)
    return (
      <form
        onSubmit={submit}
        className={cn(
          "rounded-[24px] border border-border bg-surface p-2 shadow-[0_2px_6px_rgb(0_0_0/0.04),0_12px_32px_-18px_rgb(0_0_0/0.18)] transition-[border-color] focus-within:border-border-strong",
          className,
        )}
      >
        {reply ? (
          <ComposerQuote quote={reply.quote} onCancel={cancelReply} />
        ) : null}
        <label htmlFor="pergunta" className="sr-only">
          {reply ? "Sua resposta" : "Sua pergunta"}
        </label>
        <textarea
          ref={field}
          id="pergunta"
          aria-describedby={reply ? COMPOSER_QUOTE_ID : undefined}
          data-tour="composer"
          rows={1}
          value={value}
          onChange={(e) => setValue(e.target.value.slice(0, 500))}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              send();
            } else if (e.key === "Escape" && reply) {
              e.preventDefault();
              cancelReply();
            }
          }}
          placeholder={placeholder}
          // biome-ignore lint/a11y/noAutofocus: só na página do chat, onde digitar é a ação principal
          autoFocus={autoFocus}
          className="field-sizing-content block max-h-40 min-h-11 w-full resize-none bg-transparent px-3 pt-2.5 text-[15.5px] text-ink outline-none placeholder:text-ink-faint pointer-coarse:text-base"
        />
        <div className="mt-1 flex items-center gap-1.5">
          {onAttach ? <Attach onAttach={onAttach} /> : null}
          {tools}
          <span className="ml-auto">
            <Send ready={ready} busy={busy} />
          </span>
        </div>
      </form>
    );

  return (
    <form
      onSubmit={submit}
      className={cn(
        "flex items-center gap-2 rounded-full border border-border bg-surface py-1.5 pr-1.5 pl-5 transition-colors focus-within:border-border-strong",
        className,
      )}
    >
      {onAttach ? (
        <span className="-ml-3">
          <Attach onAttach={onAttach} />
        </span>
      ) : null}
      <label htmlFor="pergunta" className="sr-only">
        Sua pergunta
      </label>
      <input
        id="pergunta"
        value={value}
        onChange={(e) => setValue(e.target.value.slice(0, 500))}
        placeholder={placeholder}
        autoComplete="off"
        // biome-ignore lint/a11y/noAutofocus: só na página do chat, onde digitar é a ação principal
        autoFocus={autoFocus}
        className="h-10 min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none focus-visible:outline-none placeholder:text-ink-faint"
      />
      <Send ready={ready} busy={busy} />
    </form>
  );
}
