"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { NAV_FORWARD } from "@/components/motion/transition-types";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { docKind, shortDocName } from "@/lib/documents";
import { dateBR } from "@/lib/format";
import { dmy, type Vigencia } from "@/lib/vigencia";
import type { OfficialDocument } from "../types";
import { FileIcon } from "./file-icon";

export type DocFamily = {
  title: string;
  current: OfficialDocument;
  status: Vigencia;
  versions: number;
  lastChange: string;
};

export const STATUS: Record<
  Vigencia,
  { label: string; dot: string; text: string }
> = {
  vigente: { label: "Em vigor", dot: "bg-success", text: "text-success" },
  futuro: { label: "Futura", dot: "bg-teal", text: "text-teal" },
  encerrado: { label: "Revogada", dot: "bg-ink-faint", text: "text-ink-soft" },
  desativado: {
    label: "Desativada",
    dot: "bg-orange",
    text: "text-orange-strong",
  },
};

const TABS: { id: "todos" | Vigencia; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "vigente", label: "Em vigor" },
  { id: "futuro", label: "Futuras" },
  { id: "encerrado", label: "Revogadas" },
  { id: "desativado", label: "Desativadas" },
];

export function StatusTag({ status }: { status: Vigencia }) {
  const s = STATUS[status];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[13px] whitespace-nowrap",
        s.text,
      )}
    >
      <span className={cn("size-1.5 rounded-full", s.dot)} />
      {s.label}
    </span>
  );
}

const cols =
  "md:grid md:grid-cols-[minmax(0,1fr)_120px_170px_90px_120px] md:items-center md:gap-6";

export function DocumentsTable({
  families,
  totalVersions,
  initialQuery,
}: {
  families: DocFamily[];
  totalVersions: number;
  initialQuery: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const [tab, setTab] = useState<"todos" | Vigencia>("todos");

  const counts = useMemo(() => {
    const c: Record<string, number> = { todos: families.length };
    for (const f of families) c[f.status] = (c[f.status] ?? 0) + 1;
    return c;
  }, [families]);

  const needle = q.trim().toLowerCase();
  const shown = families
    .filter((f) => tab === "todos" || f.status === tab)
    .filter(
      (f) =>
        !needle ||
        `${docKind(f.title).label} ${f.title} ${f.current.filename}`
          .toLowerCase()
          .includes(needle),
    )
    .toSorted(
      (a, b) =>
        Number(b.status === "vigente") - Number(a.status === "vigente") ||
        a.title.localeCompare(b.title),
    );

  return (
    <section aria-label="Lista de documentos">
      <div className="flex flex-wrap items-center justify-between gap-3 border-border border-b pb-3">
        <div
          role="tablist"
          aria-label="Situação"
          className="-mx-1 flex flex-wrap gap-1"
        >
          {TABS.filter((t) => t.id === "todos" || counts[t.id]).map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-[8px] px-2.5 text-[13.5px] transition-colors",
                tab === t.id
                  ? "bg-surface-3 font-medium text-ink"
                  : "text-ink-soft hover:bg-surface-2 hover:text-ink",
              )}
            >
              {t.label}
              <span className="text-[12px] text-ink-faint tabular-nums">
                {counts[t.id] ?? 0}
              </span>
            </button>
          ))}
        </div>
        <label className="flex h-9 w-full items-center gap-2 rounded-[8px] border border-border bg-surface px-3 text-ink-faint transition-colors focus-within:border-border-strong sm:w-[260px]">
          <Icon name="search" size={15} />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar documento"
            aria-label="Buscar documento"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-faint"
          />
        </label>
      </div>

      <div
        aria-hidden="true"
        className={cn(
          "hidden px-3 pt-4 pb-2 text-[12.5px] text-ink-faint",
          cols,
        )}
      >
        <span>Documento</span>
        <span>Situação</span>
        <span>Versão em vigor</span>
        <span>Versões</span>
        <span className="text-right">Última mudança</span>
      </div>

      {shown.length ? (
        <ul className="divide-y divide-border border-border border-y md:border-t-0">
          {shown.map((f) => {
            const d = f.current;
            return (
              <li key={f.title}>
                <Link
                  href={`/documentos/${d.id}`}
                  transitionTypes={NAV_FORWARD}
                  className={cn(
                    "group flex items-center gap-3 px-3 py-3.5 transition-colors hover:bg-surface-2",
                    cols,
                  )}
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <span className="shrink-0">
                      <FileIcon
                        filename={d.filename}
                        format={d.format}
                        size={30}
                      />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium text-[14.5px] text-ink">
                        {shortDocName(f.title)}
                      </span>
                      <span className="block truncate text-[12.5px] text-ink-faint">
                        {d.filename}
                      </span>
                    </span>
                  </span>
                  <span className="max-md:hidden">
                    <StatusTag status={f.status} />
                  </span>
                  <span className="text-[13.5px] text-ink max-md:hidden">
                    v{d.version}
                    <span className="ml-1.5 text-ink-faint">
                      {d.validTo
                        ? `até ${dmy(d.validTo)}`
                        : `desde ${dmy(d.validFrom)}`}
                    </span>
                  </span>
                  <span className="text-[13.5px] text-ink-soft tabular-nums max-md:hidden">
                    {f.versions}
                  </span>
                  <span className="flex items-center justify-end gap-2 text-[13px] text-ink-soft">
                    <span className="md:hidden">
                      <StatusTag status={f.status} />
                    </span>
                    <span className="max-md:hidden">
                      {dateBR(f.lastChange)}
                    </span>
                    <Icon
                      name="arrowRight"
                      size={15}
                      className="text-ink-faint transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-ink md:hidden"
                    />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="border-border border-t py-12 text-center text-[14px] text-ink-soft">
          Nenhum documento com esse filtro.
        </p>
      )}

      <p className="mt-4 text-[12.5px] text-ink-faint">
        {families.length} documentos · {totalVersions} versões guardadas
      </p>
    </section>
  );
}
