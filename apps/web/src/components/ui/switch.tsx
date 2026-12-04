"use client";

import { LockedAction } from "@/components/ui/locked-action";
import { cn } from "@/lib/cn";

/** Interruptor liga/desliga (role="switch"). `readOnly`: mostra o estado com cadeado na dica, sem mudar. */
export function Switch({
  on,
  onChange,
  disabled,
  readOnly,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** Modo leitura: mostra o estado, com cadeado na dica, sem mudar. */
  readOnly?: boolean;
  label: string;
}) {
  const className = cn(
    "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 disabled:opacity-50",
    on ? "bg-teal" : "bg-border-strong",
  );
  const knob = (
    <span
      className={cn(
        "absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform duration-200 ease-[var(--ease-out)]",
        on && "translate-x-5",
      )}
    />
  );
  if (readOnly)
    return (
      <LockedAction
        look="bare"
        role="switch"
        aria-checked={on}
        aria-label={label}
        className={className}
      >
        {knob}
      </LockedAction>
    );
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={className}
    >
      {knob}
    </button>
  );
}
