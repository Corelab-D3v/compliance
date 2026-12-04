import Link from "next/link";
import type { ReactNode } from "react";
import { NavPill } from "@/components/motion/nav-pill";
import { NAV_TAB } from "@/components/motion/transition-types";
import { cn } from "@/lib/cn";
import { dateBR, pct, timeBR } from "@/lib/format";
import type { Evaluation, Ratio } from "../types";

const TABS = [
  {
    href: "/avaliacoes",
    n: "01",
    label: "Avaliações",
    hint: "A prova com gabarito",
  },
  {
    href: "/conformidade",
    n: "02",
    label: "Conformidade",
    hint: "As regras em números",
  },
  {
    href: "/busca",
    n: "03",
    label: "Como ela busca",
    hint: "O grafo e o caminho da pergunta",
  },
] as const;

export function HubHeader({
  active,
  title = "Como a Lina é testada",
  lead = "Toda mudança no jeito dela responder passa por uma prova com gabarito. Aqui ficam as notas, o histórico e o que cada regra exige.",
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
        className="mx-auto mt-10 grid max-w-[760px] grid-cols-3 gap-4 sm:gap-6 text-left"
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

const SLOTS = 20;

export const scoreOf = (r?: Ratio) =>
  r && r.total > 0 ? pct(r.ok, r.total) : null;

const tone = (v: number | null) =>
  v == null
    ? "bg-surface-3"
    : v === 100
      ? "bg-success"
      : v >= 85
        ? "bg-orange"
        : "bg-danger";

export function RunStrip({
  label,
  hint,
  runs,
  pick,
}: {
  label: string;
  hint?: string;
  runs: Evaluation[];
  pick: (e: Evaluation) => Ratio | undefined;
}) {
  const points = runs.map((e) => ({ e, r: pick(e), v: scoreOf(pick(e)) }));
  const last = points.at(-1);
  const pad = Math.max(0, SLOTS - points.length);
  const full = points.filter((p) => p.v === 100).length;
  return (
    <div className="py-4">
      <div className="flex items-baseline justify-between gap-3">
        <p className="flex min-w-0 items-center gap-2 text-[14px] text-ink">
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              tone(last?.v ?? null),
            )}
          />
          <span className="truncate font-medium">{label}</span>
          {hint ? (
            <span className="truncate text-[12.5px] text-ink-faint max-sm:hidden">
              {hint}
            </span>
          ) : null}
        </p>
        <p className="shrink-0 text-[12.5px] text-ink-faint tabular-nums">
          {full} de {points.length} em 100%
          {last?.r ? (
            <span className="ml-2 font-medium text-[13px] text-ink">
              {Math.round(last.v ?? 0)}%
            </span>
          ) : null}
        </p>
      </div>
      <ol className="mt-2.5 flex h-8 items-stretch gap-[3px]">
        {Array.from({ length: pad }, (_, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: espaços vazios fixos
            key={`vazio-${i}`}
            aria-hidden="true"
            className="flex-1 rounded-[2px] bg-surface-3 max-sm:hidden"
          />
        ))}
        {points.map(({ e, r, v }) => (
          <li key={e.id} className="relative flex flex-1">
            <button
              type="button"
              aria-label={`${e.promptVersion}, ${dateBR(e.createdAt)}: ${v == null ? "sem medida" : `${Math.round(v)}%`}`}
              className="group relative flex-1 outline-none"
            >
              <span
                className={cn(
                  "block h-full rounded-[2px] transition-opacity group-hover:opacity-70 group-focus-visible:opacity-70",
                  tone(v),
                )}
              />
              <span
                role="tooltip"
                className="pointer-events-none absolute bottom-[calc(100%+8px)] left-1/2 z-10 hidden w-max max-w-[240px] -translate-x-1/2 rounded-[8px] bg-inverse px-3 py-2 text-left text-[12px] text-on-inverse shadow-lg group-hover:block group-focus-visible:block"
              >
                <span className="block font-medium">{e.promptVersion}</span>
                <span className="block opacity-75">
                  {dateBR(e.createdAt)} às {timeBR(e.createdAt)}
                </span>
                <span className="mt-1 block tabular-nums">
                  {v == null
                    ? "sem medida"
                    : `${Math.round(v)}% · ${r?.ok} de ${r?.total}`}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ol>
      <div className="mt-1.5 flex justify-between text-[12px] text-ink-faint">
        <span>{points[0] ? dateBR(points[0].e.createdAt) : ""}</span>
        <span>última rodada</span>
      </div>
    </div>
  );
}

export const totalOf = (e?: Evaluation) =>
  e?.summary.sets.find((s) => s.name === "total");
