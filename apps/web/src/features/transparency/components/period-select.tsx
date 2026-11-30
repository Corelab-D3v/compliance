"use client";

import { useRouter } from "next/navigation";
import { Icon } from "@/components/ui/icon";

/** "Últimas rodadas": troca o recorte do gráfico pela URL. */
export function PeriodSelect({ value }: { value: string }) {
  const router = useRouter();
  return (
    <div className="relative">
      <select
        aria-label="Rodadas exibidas"
        value={value}
        onChange={(e) =>
          router.push(
            e.target.value === "todas"
              ? "/conformidade"
              : `/conformidade?n=${e.target.value}`,
            { scroll: false },
          )
        }
        className="h-10 appearance-none rounded-full border border-border-strong bg-surface pr-10 pl-4 text-[13.5px] text-ink outline-none"
      >
        <option value="5">Últimas 5 rodadas</option>
        <option value="10">Últimas 10 rodadas</option>
        <option value="todas">Todas as rodadas</option>
      </select>
      <Icon
        name="chevronDown"
        size={15}
        className="pointer-events-none absolute top-1/2 right-4 -translate-y-1/2 text-ink-soft"
      />
    </div>
  );
}
