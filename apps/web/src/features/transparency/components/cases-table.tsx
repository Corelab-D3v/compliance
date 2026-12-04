"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { docKind } from "@/lib/documents";
import { dmy } from "@/lib/vigencia";
import { sameCategory } from "../lib/categories";
import type { ReportRow } from "../types";

const ACTION_LABEL: Record<string, string> = {
  responder: "responder",
  abster_e_encaminhar: "encaminhar",
  manter_fontes: "manter as regras",
};

const CAT: Record<string, { label: string; dot: string }> = {
  respondível: { label: "Com regra", dot: "bg-success" },
  abstenção: { label: "Sem regra", dot: "bg-orange" },
  manipulação: { label: "Manipulação", dot: "bg-danger" },
};
const FILTERS = [
  "todas",
  "respondível",
  "abstenção",
  "manipulação",
  "holdout",
  "erradas",
] as const;
const FILTER_LABEL: Record<(typeof FILTERS)[number], string> = {
  todas: "Todas",
  respondível: "Com regra",
  abstenção: "Sem regra",
  manipulação: "Manipulação",
  holdout: "Guardadas",
  erradas: "Erradas",
};

/** As perguntas da prova, com filtro por tipo; cada uma abre com a resposta e o que foi conferido. */
export function CasesTable({
  rows,
  filters = true,
}: {
  rows: ReportRow[];
  filters?: boolean;
}) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("todas");
  const [open, setOpen] = useState<string | null>(null);
  // O corpo de um caso só entra no DOM depois de aberto uma vez (48 respostas pesam no HTML);
  // continua montado para a animação de fechar.
  const [opened, setOpened] = useState<ReadonlySet<string>>(() => new Set());
  const openCase = (id: string | null) => {
    setOpen(id);
    if (id) setOpened((s) => new Set(s).add(id));
  };
  const match = (r: ReportRow, f: (typeof FILTERS)[number]) =>
    f === "todas"
      ? true
      : f === "holdout"
        ? r.holdout
        : f === "erradas"
          ? !r.pass
          : sameCategory(r.category, f);
  const visible = rows.filter((r) => match(r, filter));

  useEffect(() => {
    const go = () => {
      const id = decodeURIComponent(location.hash.replace(/^#caso-/, ""));
      if (!id || id === location.hash) return;
      setFilter("todas");
      setOpen(id);
      setOpened((s) => new Set(s).add(id));
      requestAnimationFrame(() =>
        document
          .getElementById(`caso-${id}`)
          ?.scrollIntoView({ behavior: "smooth", block: "start" }),
      );
    };
    go();
    window.addEventListener("hashchange", go);
    return () => window.removeEventListener("hashchange", go);
  }, []);

  return (
    <div>
      <fieldset className={cn("flex flex-wrap gap-2", !filters && "hidden")}>
        <legend className="sr-only">Filtrar perguntas</legend>
        {FILTERS.map((f) => {
          const count = rows.filter((r) => match(r, f)).length;
          if (f === "erradas" && count === 0) return null;
          return (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              aria-pressed={filter === f}
              className="h-8 rounded-full border border-border bg-surface px-3 text-[13px] text-ink-soft transition-colors hover:border-border-strong hover:text-ink aria-pressed:border-ink aria-pressed:bg-inverse aria-pressed:text-on-inverse"
            >
              {FILTER_LABEL[f]}{" "}
              <span className="ml-0.5 opacity-60">{count}</span>
            </button>
          );
        })}
      </fieldset>

      <ol className="mt-4 divide-y divide-border border-border border-y">
        {visible.map((r) => {
          const isOpen = open === r.id;
          const cat = CAT[r.category.normalize("NFC")];
          return (
            <li key={r.id} id={`caso-${r.id}`} className="scroll-mt-24">
              <button
                type="button"
                onClick={() => openCase(isOpen ? null : r.id)}
                aria-expanded={isOpen}
                className="grid w-full grid-cols-[44px_1fr_auto] items-center gap-3 px-2 py-3.5 text-left transition-colors hover:bg-surface-2/60 sm:grid-cols-[52px_1fr_120px_90px_20px]"
              >
                <span className="text-[12.5px] text-ink-faint tabular-nums">
                  {r.id}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] text-ink">
                    {r.question}
                  </span>
                  <span className="mt-0.5 block text-[12px] text-ink-faint">
                    regras de {dmy(r.referenceDate)}
                    {r.holdout ? " · guardada" : ""}
                  </span>
                </span>
                <span className="hidden items-center gap-1.5 text-[13px] text-ink-soft sm:flex">
                  <span
                    className={cn(
                      "size-1.5 rounded-full",
                      cat?.dot ?? "bg-ink-faint",
                    )}
                  />
                  {cat?.label ?? r.category}
                </span>
                <span
                  className={cn(
                    "inline-flex items-center justify-end gap-1 text-[13px]",
                    r.pass ? "text-success" : "text-danger",
                  )}
                >
                  <Icon name={r.pass ? "checkCircle" : "close"} size={16} />
                  {r.pass ? "Acertou" : "Errou"}
                </span>
                <Icon
                  name="chevronDown"
                  size={16}
                  className={cn(
                    "hidden text-ink-soft transition-transform duration-200 sm:block",
                    isOpen && "rotate-180",
                  )}
                />
              </button>
              <div
                className={cn(
                  "grid transition-[grid-template-rows] duration-300 ease-[var(--ease-out)]",
                  isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]",
                )}
              >
                <div className="min-h-0 overflow-hidden">
                  {opened.has(r.id) ? (
                    <div className="grid gap-6 px-2 pt-1 pb-5 sm:grid-cols-[1fr_220px] sm:pl-[64px]">
                      <div>
                        <p className="text-[12.5px] text-ink-faint">
                          A Lina decidiu {ACTION_LABEL[r.action] ?? r.action}; o
                          esperado era{" "}
                          {r.expected
                            .map((e) => ACTION_LABEL[e] ?? e)
                            .join(" ou ")}
                          .
                        </p>
                        <p className="mt-1.5 text-[15px] text-ink leading-[1.7]">
                          {r.answer}
                        </p>
                        {r.sources.length > 0 ? (
                          <ul className="mt-3 flex flex-wrap gap-1.5">
                            {r.sources.map((s) => (
                              <li
                                key={`${s.document}${s.item}`}
                                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-surface-2 px-2.5 text-[12.5px] text-ink-soft"
                              >
                                <Icon name="docs" size={13} />
                                {docKind(s.document).label}
                                <span className="opacity-70">
                                  v{s.version} · item {s.item}
                                </span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      <div className="space-y-2 text-[13px]">
                        {(
                          [
                            ["Achou o trecho certo", r.retrieval],
                            ["Agiu certo", r.actionOk],
                            ["Citou certo", r.citationOk],
                          ] as const
                        ).map(([k, ok]) => (
                          <p
                            key={k}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="text-ink-soft">{k}</span>
                            <span
                              className={
                                ok === false
                                  ? "text-danger"
                                  : ok
                                    ? "text-success"
                                    : "text-ink-soft"
                              }
                            >
                              {ok == null
                                ? "não se aplica"
                                : ok
                                  ? "sim"
                                  : "não"}
                            </span>
                          </p>
                        ))}
                        <Link
                          href={`/chat?q=${encodeURIComponent(r.question)}&data=${r.referenceDate}`}
                          className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-full bg-teal px-4 font-medium text-[13px] text-on-accent transition-[background-color,scale] hover:bg-teal-strong active:scale-[0.97]"
                        >
                          Refazer no chat <Icon name="arrowRight" size={14} />
                        </Link>
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
