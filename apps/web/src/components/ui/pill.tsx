import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type PillTone = "green" | "orange" | "blue" | "gray" | "purple";

const TONE: Record<PillTone, string> = {
  green: "bg-pill-green text-pill-green-ink",
  orange: "bg-pill-orange text-pill-orange-ink",
  blue: "bg-pill-blue text-pill-blue-ink",
  gray: "bg-pill-gray text-pill-gray-ink",
  purple: "bg-pill-purple text-pill-purple-ink",
};

/** Etiqueta de situação: sempre com texto, a cor só reforça. */
export function Pill({
  tone,
  children,
  className,
}: {
  tone: PillTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 font-medium text-[12.5px]",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}
