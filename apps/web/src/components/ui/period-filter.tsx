"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { DateRangePicker } from "@/components/ui/date-range-picker";
import { type DayRange, rangeParams } from "@/lib/day-range";

/**
 * O período de uma lista na URL (`?de=&ate=`), para recarregar e compartilhar.
 * `params` são os outros filtros que ficam; mudar o período volta à página 1 e solta o item aberto.
 */
export function PeriodFilter({
  path,
  params,
  value,
  today,
  className,
}: {
  path: string;
  params: Record<string, string | undefined>;
  value?: DayRange;
  today: string;
  className?: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <DateRangePicker
      value={value}
      today={today}
      pending={pending}
      className={className}
      onChange={(range) => {
        const q = new URLSearchParams();
        for (const [k, v] of Object.entries({
          ...params,
          ...rangeParams(range),
        }))
          if (v) q.set(k, v);
        start(() =>
          router.push(`${path}${q.size ? `?${q}` : ""}`, { scroll: false }),
        );
      }}
    />
  );
}
