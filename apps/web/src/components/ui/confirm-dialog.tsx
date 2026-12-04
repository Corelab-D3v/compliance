"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import { outlineButton } from "@/components/ui/page-header";
import { cn } from "@/lib/cn";

/** Ação destrutiva: texto `surface` (inverte com o tema) para passar AA também no escuro. */
export const dangerButton =
  "inline-flex h-10 items-center justify-center gap-2 rounded-[8px] bg-danger px-4 font-medium text-[13.5px] text-surface transition-[scale,opacity] duration-150 hover:opacity-90 active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-danger focus-visible:outline-offset-2 pointer-coarse:h-11";

/**
 * Confirmação com <dialog> nativo (showModal): prende o foco e Esc fecha. O foco começa em
 * "Cancelar", para Enter nunca confirmar sem querer. Clique fora também cancela.
 * No celular é folha de baixo, como as gavetas do chat.
 */
export function ConfirmDialog({
  open,
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancelar",
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  /** O que acontece se confirmar; vira o aria-describedby. */
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  /** Fechou sem confirmar (Cancelar, Esc ou clique fora) ou depois de confirmar. */
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // O dialog fica sempre montado: autoFocus do React já passou, então o foco vai aqui
      cancel.current?.focus();
    } else if (!open && d.open) d.close();
  }, [open]);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: clique no fundo fecha; no teclado, Esc (nativo do dialog)
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-desc`}
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && ref.current?.close()}
      className={cn(
        "max-h-none max-w-none bg-surface p-0 text-left text-ink backdrop:bg-scrim open:backdrop:animate-fade",
        // Celular: folha de baixo
        "m-0 mt-auto w-full rounded-t-[20px] open:animate-[sheet-up_420ms_var(--ease-drawer)_both]",
        // A partir de sm: caixa centralizada
        "sm:m-auto sm:w-[min(440px,calc(100vw-32px))] sm:rounded-[14px] sm:border sm:border-border sm:shadow-[0_30px_60px_-30px_rgb(0_0_0/0.35)] sm:open:animate-rise",
      )}
    >
      <div className="px-6 pt-6 pb-[max(24px,env(safe-area-inset-bottom))]">
        <div
          aria-hidden
          className="mx-auto -mt-2 mb-4 h-1 w-10 rounded-full bg-border-strong sm:hidden"
        />
        <h2 id={`${id}-title`} className="font-semibold text-[18px]">
          {title}
        </h2>
        <div
          id={`${id}-desc`}
          className="mt-2 space-y-2 text-[14px] text-ink-soft leading-relaxed"
        >
          {children}
        </div>
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button
            ref={cancel}
            type="button"
            onClick={() => ref.current?.close()}
            className={cn(
              outlineButton,
              "justify-center focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 pointer-coarse:h-11",
            )}
          >
            {cancelLabel}
          </button>
          <button type="button" onClick={onConfirm} className={dangerButton}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
