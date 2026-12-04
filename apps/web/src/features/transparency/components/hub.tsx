import Link from "next/link";
import type { ReactNode } from "react";
import { NavPill } from "@/components/motion/nav-pill";
import { NAV_TAB } from "@/components/motion/transition-types";
import { cn } from "@/lib/cn";
import type { Evaluation } from "../types";

const TABS = [
  {
    href: "/avaliacoes",
    n: "01",
    label: "Como é testada",
    hint: "A nota, os modelos e os erros",
  },
  {
    href: "/busca",
    n: "02",
    label: "Como ela busca",
    hint: "O grafo e o caminho da pergunta",
  },
] as const;

export function HubHeader({
  active,
  title = "Como a Lina é testada",
  lead = "Toda mudança no jeito dela responder passa por uma prova de 55 perguntas com gabarito. Aqui ficam a nota, a comparação entre modelos e onde ela errou.",
}: {
  active: (typeof TABS)[number]["href"];
  title?: string;
  lead?: string;
}) {
  return (
    <header className="mx-auto max-w-[760px] pt-12 text-center lg:pt-16">
      <p className="text-[13px] text-ink-faint">Transparência</p>
      <h1 className="display mt-3 text-[clamp(32px,4.2vw,52px)] text-ink leading-[1.05]">
        {title}
      </h1>
      <p className="mx-auto mt-4 max-w-[54ch] text-[16px] text-ink-soft leading-relaxed">
        {lead}
      </p>
      <nav
        aria-label="Seções da transparência"
        className="mx-auto mt-10 grid max-w-[520px] grid-cols-2 gap-4 sm:gap-6 text-left"
      >
        {TABS.map((t) => {
          const on = t.href === active;
          return (
            <Link
              key={t.href}
              href={t.href}
              prefetch
              transitionTypes={NAV_TAB}
              aria-current={on ? "page" : undefined}
              className={cn(
                "group relative isolate border-t-2 pt-3 transition-colors",
                on
                  ? "border-border"
                  : "border-border hover:border-border-strong",
              )}
            >
              {on ? (
                <NavPill
                  name="hub-tab"
                  className="inset-x-0 -top-0.5 h-0.5 bg-ink"
                />
              ) : null}
              <span className="block text-[12px] text-ink-faint tabular-nums">
                {t.n}
              </span>
              <span
                className={cn(
                  "mt-0.5 block font-semibold text-[15px]",
                  on ? "text-ink" : "text-ink-soft group-hover:text-ink",
                )}
              >
                {t.label}
              </span>
              <span className="block text-[13px] text-ink-faint max-sm:hidden">
                {t.hint}
              </span>
            </Link>
          );
        })}
      </nav>
    </header>
  );
}

export function HubBody({
  index,
  children,
}: {
  index: { id: string; label: string }[];
  children: ReactNode;
}) {
  return (
    <div className="mt-12 grid gap-10 border-border border-t pt-10 lg:grid-cols-[200px_minmax(0,1fr)]">
      <nav
        aria-label="Nesta página"
        className="max-lg:hidden lg:sticky lg:top-[84px] lg:self-start"
      >
        <ol className="space-y-1">
          {index.map((s, i) => (
            <li key={s.id}>
              <a
                href={`#${s.id}`}
                className="flex gap-3 rounded-[6px] px-2 py-1.5 text-[13.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <span className="w-5 text-ink-faint tabular-nums">
                  {String(i + 1).padStart(2, "0")}
                </span>
                {s.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>
      <div className="min-w-0 space-y-14">{children}</div>
    </div>
  );
}

export function Section({
  id,
  title,
  aside,
  children,
}: {
  id: string;
  title: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-t`}
      data-reveal
      className="scroll-mt-24"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 id={`${id}-t`} className="font-semibold text-[20px] text-ink">
          {title}
        </h2>
        {aside ? (
          <div className="text-[13px] text-ink-faint">{aside}</div>
        ) : null}
      </div>
      <div className="mt-4">{children}</div>
    </section>
  );
}

export const totalOf = (e?: Evaluation) =>
  e?.summary.sets.find((s) => s.name === "total");
