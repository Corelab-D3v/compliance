"use client";

import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

/** Link "o que é isso?" que abre uma explicação curta por cima do conteúdo, sem empurrar o layout. */
export function InfoPopover({
  label,
  title,
  children,
  className,
}: {
  label: string;
  title: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      trigger.current?.focus();
    };
    // Clicar fora ou levar o foco para fora fecha; Esc fecha e volta ao botão
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={box} className={cn("relative", className)}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen((o) => !o)}
        className="press -mx-1 inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-1 text-[12.5px] text-teal underline-offset-2 hover:underline pointer-coarse:h-9"
      >
        <Icon name="info" size={14} />
        {label}
      </button>
      <section
        id={id}
        aria-label={title}
        className={cn(
          "absolute top-[calc(100%+6px)] right-0 z-30 w-[min(360px,calc(100vw-48px))] origin-top-right rounded-[14px] border border-border bg-surface p-4 text-[13px] text-ink-soft leading-relaxed shadow-[0_24px_48px_-20px_rgb(0_0_0/0.28)] transition-[opacity,scale,display] transition-discrete duration-200 ease-[var(--ease-out)] motion-reduce:transition-opacity",
          open
            ? "scale-100 opacity-100 starting:scale-[0.97] starting:opacity-0"
            : "pointer-events-none hidden scale-[0.97] opacity-0",
        )}
      >
        <p className="mb-1.5 font-medium text-[13.5px] text-ink">{title}</p>
        {children}
      </section>
    </div>
  );
}
