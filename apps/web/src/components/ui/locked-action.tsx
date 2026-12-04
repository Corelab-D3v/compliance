"use client";

import {
  type ButtonHTMLAttributes,
  type ReactNode,
  useId,
  useState,
} from "react";
import { cn } from "@/lib/cn";
import { Icon } from "./icon";

export const TEAM_ONLY = "Só a equipe de compliance";

type LockedActionProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  "onClick" | "disabled" | "type" | "children"
> & {
  children: ReactNode;
  /**
   * `button`: aplica a cara de travado (fundo neutro, cadeado) sobre o formato que vem em className
   * (altura, raio, padding). `bare`: className desenha tudo (Switch, opções), só esmaece.
   */
  look?: "button" | "bare";
  hint?: string;
  /** Lado do botão em que a dica se alinha; "end" para ações à direita do cartão. */
  align?: "start" | "end";
  wrapperClassName?: string;
};

/**
 * Ação da equipe vista por quem não é admin: aparece no lugar, com cadeado e a dica, mas não faz
 * nada. `aria-disabled` (e não `disabled`) para continuar no Tab e o leitor de tela ler rótulo e
 * dica; `type="button"` para não enviar o form em volta. A proteção de verdade é a API (403).
 */
export function LockedAction({
  children,
  className,
  look = "button",
  hint = TEAM_ONLY,
  align = "end",
  wrapperClassName,
  ...rest
}: LockedActionProps) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  return (
    <span className={cn("group/lock relative inline-flex", wrapperClassName)}>
      <button
        {...rest}
        type="button"
        aria-disabled="true"
        aria-describedby={id}
        // Toque não foca o botão no iOS: o clique abre a dica
        onClick={() => setOpen((v) => !v)}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          setOpen(false);
          setDismissed(false);
        }}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          setOpen(false);
          setDismissed(true);
        }}
        className={cn(
          "cursor-not-allowed",
          look === "button"
            ? "inline-flex items-center justify-center gap-2 border border-border-strong border-dashed bg-surface-2 text-ink-soft"
            : "opacity-60",
          className,
        )}
      >
        {look === "button" ? (
          <Icon name="lock" size={15} className="text-ink-faint" />
        ) : null}
        {children}
      </button>
      <span
        role="tooltip"
        id={id}
        className={cn(
          "pointer-events-none absolute bottom-full z-20 mb-2 flex w-max max-w-[min(260px,calc(100vw-32px))] items-center gap-1.5 rounded-[8px] bg-inverse px-2.5 py-1.5 font-normal text-[12px] text-on-inverse normal-case leading-snug tracking-normal shadow-[0_6px_18px_-6px_rgb(0_0_0/0.35)] transition-[opacity,translate] duration-150 ease-[var(--ease-out)]",
          align === "end" ? "right-0" : "left-0",
          open
            ? "translate-y-0 opacity-100"
            : cn(
                "translate-y-0.5 opacity-0",
                !dismissed &&
                  "group-hover/lock:translate-y-0 group-hover/lock:opacity-100",
              ),
        )}
      >
        <Icon name="lock" size={12} />
        {hint}
      </span>
    </span>
  );
}
