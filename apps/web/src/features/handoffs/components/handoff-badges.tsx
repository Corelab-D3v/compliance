import { Icon } from "@/components/ui/icon";
import { Pill } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import { DECISION, KIND } from "../lib/decision";
import type { HandoffDecision, HandoffKind } from "../types";

const small = "h-6 gap-1 px-2 text-[11.5px]";

/** Selo do motivo do encaminhamento: texto sempre visível, a cor e o ícone só reforçam. */
export function KindBadge({
  kind,
  size = "md",
  className,
}: {
  kind: HandoffKind;
  size?: "sm" | "md";
  className?: string;
}) {
  const k = KIND[kind];
  return (
    <Pill tone={k.tone} className={cn(size === "sm" && small, className)}>
      <Icon name={k.icon} size={size === "sm" ? 12 : 13} strokeWidth={2.2} />
      {k.label}
    </Pill>
  );
}

/** Decisão de cadastro registrada pela equipe. `client`: o texto que o cliente vê no chat. */
export function DecisionBadge({
  decision,
  client,
  size = "md",
  className,
}: {
  decision: HandoffDecision;
  client?: boolean;
  size?: "sm" | "md";
  className?: string;
}) {
  const d = DECISION[decision];
  return (
    <Pill tone={d.tone} className={cn(size === "sm" && small, className)}>
      <Icon name={d.icon} size={size === "sm" ? 12 : 13} strokeWidth={2.4} />
      {client ? d.client : d.label}
    </Pill>
  );
}
