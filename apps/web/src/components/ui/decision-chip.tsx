import type { ReactNode } from "react";
import { Icon, type IconName, iconPaths } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type Decision =
  | "responder"
  | "abster_e_encaminhar"
  | "manter_fontes"
  | "conversar";

export const DECISION: Record<
  Decision,
  { label: string; short: string; icon: IconName; cls: string }
> = {
  responder: {
    label: "Respondeu com fonte",
    short: "Respondeu",
    icon: "checkCircle",
    cls: "bg-teal-soft text-teal",
  },
  abster_e_encaminhar: {
    label: "Encaminhou à equipe",
    short: "Encaminhou",
    icon: "arrowUpRight",
    cls: "bg-amber-soft text-amber-ink",
  },
  manter_fontes: {
    label: "Recusou a instrução",
    short: "Recusou",
    icon: "shield",
    cls: "bg-pill-purple text-pill-purple-ink",
  },
  // "Oi", "obrigado": sem regra nem fonte, por isso neutro
  conversar: {
    label: "Conversa, sem regra",
    short: "Conversa",
    icon: "chat",
    cls: "bg-surface-2 text-ink-soft",
  },
};

/** Ícone que entra uma vez: ✓ se desenha, seta desliza, escudo assenta. Mesmos traços do `Icon`. */
function AnimatedIcon({ action }: { action: Decision }) {
  const parts: Record<Decision, ReactNode> = {
    responder: (
      <>
        {/* checkCircle em duas partes: o círculo fica, só o ✓ se desenha */}
        <path d="M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18" />
        <path
          d="M8 12.3l2.8 2.7L16 9.5"
          pathLength={1}
          className="decision-draw"
        />
      </>
    ),
    abster_e_encaminhar: (
      <path d={iconPaths.arrowUpRight} className="decision-slide" />
    ),
    manter_fontes: <path d={iconPaths.shield} className="decision-settle" />,
    conversar: <path d={iconPaths.chat} />,
  };
  return (
    <svg
      width={13}
      height={13}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="shrink-0"
    >
      {parts[action]}
    </svg>
  );
}

export function DecisionChip({
  action,
  short,
  animate,
  className,
}: {
  action: Decision;
  short?: boolean;
  /** A decisão acabou de chegar: o ícone entra uma vez (o texto já aparece pronto). */
  animate?: boolean;
  className?: string;
}) {
  const d = DECISION[action];
  return (
    <span
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center gap-1.5 rounded-full px-2 font-medium text-[12px]",
        d.cls,
        className,
      )}
    >
      {animate ? (
        <AnimatedIcon action={action} />
      ) : (
        <Icon name={d.icon} size={13} strokeWidth={2.2} />
      )}
      {short ? d.short : d.label}
    </span>
  );
}
