import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

const step =
  "inline-flex h-8 items-center gap-1 rounded-full px-3 text-[12.5px] transition-colors";

/** Anterior / próxima de uma lista paginada na API. Some quando há uma página só. */
export function Pager({
  page,
  totalPages,
  href,
  label,
  className,
}: {
  page: number;
  totalPages: number;
  href: (page: number) => string;
  label: string;
  className?: string;
}) {
  if (totalPages <= 1) return null;
  const prev = page > 1 ? page - 1 : null;
  const next = page < totalPages ? page + 1 : null;
  return (
    <nav
      aria-label={label}
      className={cn("flex items-center justify-between gap-2", className)}
    >
      {prev ? (
        <Link
          href={href(prev)}
          scroll={false}
          className={cn(
            step,
            "text-ink-soft hover:bg-surface-2 hover:text-ink",
          )}
        >
          <Icon name="arrowLeft" size={13} /> Anterior
        </Link>
      ) : (
        <span className={cn(step, "text-ink-faint")} aria-hidden="true" />
      )}
      <span className="text-[12px] text-ink-faint tabular-nums">
        Página {page} de {totalPages}
      </span>
      {next ? (
        <Link
          href={href(next)}
          scroll={false}
          className={cn(
            step,
            "text-ink-soft hover:bg-surface-2 hover:text-ink",
          )}
        >
          Próxima <Icon name="arrowRight" size={13} />
        </Link>
      ) : (
        <span className={cn(step, "text-ink-faint")} aria-hidden="true" />
      )}
    </nav>
  );
}

/** `?page=` da URL: inteiro ≥ 1, senão 1. */
export function pageParam(v: string | string[] | undefined) {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}
