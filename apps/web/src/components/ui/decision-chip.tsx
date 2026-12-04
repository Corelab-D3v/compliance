import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type Decision = "responder" | "abster_e_encaminhar" | "manter_fontes";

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
    icon: "close",
    cls: "bg-pill-purple text-pill-purple-ink",
  },
};

export function DecisionChip({
  action,
  short,
  className,
}: {
  action: Decision;
  short?: boolean;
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
      <Icon name={d.icon} size={13} strokeWidth={2.2} />
      {short ? d.short : d.label}
    </span>
  );
}
