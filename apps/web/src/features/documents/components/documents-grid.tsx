"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Pill, type PillTone } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import { docKind } from "@/lib/documents";
import { dateBR } from "@/lib/format";
import { type Vigencia, vigenciaOf } from "@/lib/vigencia";
import type { OfficialDocument } from "../types";
import { FileIcon } from "./file-icon";

const SITUACAO: Record<Vigencia, { tone: PillTone; label: string }> = {
  vigente: { tone: "green", label: "Vigente" },
  futuro: { tone: "blue", label: "Futura" },
  encerrado: { tone: "gray", label: "Revogada" },
  desativado: { tone: "orange", label: "Desativada" },
};

const TABS: { key: "todos" | Vigencia; label: string }[] = [
  { key: "todos", label: "Todos" },
  { key: "vigente", label: "Vigentes" },
  { key: "futuro", label: "Futuras" },
  { key: "encerrado", label: "Revogadas" },
  { key: "desativado", label: "Desativadas" },
];

const day = (d: string) => dateBR(`${d}T12:00:00Z`);
const period = (d: OfficialDocument) =>
  d.validTo
    ? `${day(d.validFrom)} → ${day(d.validTo)}`
    : `desde ${day(d.validFrom)}`;
const size = (b: number) =>
  b < 1024
    ? `${b} B`
    : b < 1048576
      ? `${Math.round(b / 1024)} KB`
      : `${(b / 1048576).toFixed(1)} MB`;

function Menu({ doc }: { doc: OfficialDocument }) {
  return (
    <details className="group relative">
      <summary
        aria-label={`Mais opções de ${docKind(doc.filename).label} v${doc.version}`}
        className="grid size-8 cursor-pointer list-none place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink [&::-webkit-details-marker]:hidden"
      >
        <Icon name="more" size={20} strokeWidth={3} />
      </summary>
      <div className="absolute top-9 right-0 z-20 w-52 animate-fade rounded-[12px] border border-border bg-surface p-1.5 shadow-[var(--shadow-card)]">
        <Link
          href={`/documentos/${doc.id}`}
          className="flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] hover:bg-surface-2"
        >
          <Icon name="eye" size={15} /> Abrir
        </Link>
        <a
          href={`/documentos/${doc.id}/original`}
          className="flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] hover:bg-surface-2"
        >
          <Icon name="download" size={15} /> Baixar original
        </a>
        <Link
          href={`/chat?q=${encodeURIComponent(`O que diz o ${docKind(doc.filename).label.toLowerCase()}?`)}&data=${doc.validFrom}`}
          className="flex items-center gap-2 rounded-[8px] px-3 py-2 text-[13px] hover:bg-surface-2"
        >
          <Icon name="chat" size={15} /> Perguntar à Lina
        </Link>
      </div>
    </details>
  );
}

function Status({ v }: { v: Vigencia }) {
  const st = SITUACAO[v];
  return (
    <Pill tone={st.tone} className="h-6 px-2.5 text-[12px]">
      <span className="size-1.5 rounded-full bg-current" />
      {st.label}
    </Pill>
  );
}

type Collection = {
  label: string;
  sample: OfficialDocument;
  versions: number;
  current?: OfficialDocument;
};

export function DocumentsGrid({
  docs,
  today,
  initialQuery,
}: {
  docs: OfficialDocument[];
  today: string;
  initialQuery: string;
}) {
  const [q, setQ] = useState(initialQuery);
  const [kind, setKind] = useState<string | null>(null);
  const [tab, setTab] = useState<"todos" | Vigencia>("todos");
  const [view, setView] = useState<"lista" | "grade">("lista");

  const collections = useMemo(() => {
    const map = new Map<string, Collection>();
    for (const d of docs) {
      const label = docKind(d.filename).label;
      const c = map.get(label) ?? { label, sample: d, versions: 0 };
      c.versions++;
      if (vigenciaOf(d, today) === "vigente") c.current = d;
      map.set(label, c);
    }
    return [...map.values()].sort(
      (a, b) =>
        Number(!!b.current) - Number(!!a.current) || b.versions - a.versions,
    );
  }, [docs, today]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { todos: docs.length };
    for (const d of docs) {
      const v = vigenciaOf(d, today);
      c[v] = (c[v] ?? 0) + 1;
    }
    return c;
  }, [docs, today]);

  const visible = docs.filter((d) => {
    const k = docKind(d.filename).label;
    const text = `${d.title} ${d.filename} ${k} v${d.version}`.toLowerCase();
    return (
      (!q || text.includes(q.toLowerCase())) &&
      (!kind || k === kind) &&
      (tab === "todos" || vigenciaOf(d, today) === tab)
    );
  });

  return (
    <div className="space-y-6">
      <section aria-labelledby="colecoes">
        <div className="flex items-baseline justify-between">
          <h2 id="colecoes" className="font-medium text-[15px] text-ink">
            Coleções
          </h2>
          {kind ? (
            <button
              type="button"
              onClick={() => setKind(null)}
              className="text-[13px] text-ink-soft hover:text-ink"
            >
              Limpar seleção
            </button>
          ) : null}
        </div>
        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
          {collections.map((c, i) => {
            const on = kind === c.label;
            return (
              <li
                key={c.label}
                style={{
                  animation: `rise 420ms var(--ease-out) ${i * 35}ms both`,
                }}
              >
                <button
                  type="button"
                  onClick={() => setKind(on ? null : c.label)}
                  aria-pressed={on}
                  className={cn(
                    "relative flex h-full w-full flex-col items-start rounded-[16px] border p-4 text-left transition-[background-color,border-color,transform] duration-150 active:scale-[0.98]",
                    on
                      ? "border-teal-strong bg-teal-strong text-on-accent"
                      : "border-border bg-surface hover:border-border-strong",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-10 place-items-center rounded-[10px]",
                      on ? "bg-on-accent/15" : "bg-surface-2",
                    )}
                  >
                    <FileIcon
                      filename={c.sample.filename}
                      format={c.sample.format}
                      size={20}
                    />
                  </span>
                  {on ? (
                    <Icon
                      name="checkCircle"
                      size={18}
                      className="absolute top-3.5 right-3.5"
                    />
                  ) : null}
                  <span className="mt-3 font-medium text-[14px] leading-snug">
                    {c.label}
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 text-[12px]",
                      on ? "text-on-accent/75" : "text-ink-faint",
                    )}
                  >
                    {c.current
                      ? `v${c.current.version} vigente`
                      : "sem versão vigente"}
                    {" · "}
                    {c.versions} {c.versions === 1 ? "versão" : "versões"}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="card overflow-hidden" aria-label="Versões">
        <div className="flex flex-wrap items-center gap-3 border-border border-b px-4 py-3 sm:px-5">
          <div
            role="tablist"
            aria-label="Situação"
            className="-mx-1 flex min-w-0 flex-1 gap-1 overflow-x-auto px-1 [scrollbar-width:none]"
          >
            {TABS.filter((t) => t.key === "todos" || counts[t.key]).map((t) => {
              const on = tab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  onClick={() => setTab(t.key)}
                  className={cn(
                    "flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] transition-colors duration-150",
                    on
                      ? "bg-teal-strong text-on-accent"
                      : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {t.label}
                  <span
                    className={cn(
                      "tabular-nums text-[12px]",
                      on ? "text-on-accent/70" : "text-ink-faint",
                    )}
                  >
                    {counts[t.key] ?? 0}
                  </span>
                </button>
              );
            })}
          </div>
          <label className="flex h-9 w-full items-center gap-2 rounded-full border border-border bg-surface-2 px-3.5 transition-colors focus-within:border-teal sm:w-[240px]">
            <Icon name="search" size={15} className="text-ink-soft" />
            <span className="sr-only">Buscar documentos</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Buscar por nome ou versão"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-faint"
            />
          </label>
          <fieldset className="flex rounded-full border border-border bg-surface-2 p-0.5">
            <legend className="sr-only">Visualização</legend>
            {(["lista", "grade"] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                aria-label={v === "lista" ? "Lista" : "Grade"}
                onClick={() => setView(v)}
                className={cn(
                  "grid h-8 w-9 place-items-center rounded-full transition-colors duration-150",
                  view === v
                    ? "bg-surface text-ink shadow-sm"
                    : "text-ink-faint hover:text-ink",
                )}
              >
                <Icon name={v === "lista" ? "menu" : "folder"} size={16} />
              </button>
            ))}
          </fieldset>
        </div>

        {visible.length === 0 ? (
          <div className="grid place-items-center px-6 py-16 text-center">
            <span className="grid size-11 place-items-center rounded-[12px] bg-surface-2 text-ink-soft">
              <Icon name="search" size={20} />
            </span>
            <p className="mt-3 font-medium text-[14px] text-ink">
              Nenhuma versão com esses filtros
            </p>
            <p className="mt-1 text-[13px] text-ink-soft">
              Tente outro nome ou volte para todas as situações.
            </p>
            <button
              type="button"
              onClick={() => {
                setQ("");
                setKind(null);
                setTab("todos");
              }}
              className="mt-4 h-9 rounded-full border border-border-strong px-4 text-[13px] text-ink hover:bg-surface-2"
            >
              Limpar filtros
            </button>
          </div>
        ) : view === "lista" ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left">
              <thead>
                <tr className="text-[12px] text-ink-faint">
                  <th className="py-2.5 pr-3 pl-5 font-normal">Documento</th>
                  <th className="px-3 font-normal">Vale</th>
                  <th className="px-3 font-normal">Situação</th>
                  <th className="px-3 font-normal">Tamanho</th>
                  <th className="px-3 font-normal">Enviado em</th>
                  <th className="w-12 pr-4" />
                </tr>
              </thead>
              <tbody>
                {visible.map((d) => (
                  <tr
                    key={d.id}
                    className="group relative border-border border-t transition-colors hover:bg-surface-2/60"
                  >
                    <td className="py-3 pr-3 pl-5">
                      <div className="flex items-center gap-3">
                        <FileIcon
                          filename={d.filename}
                          format={d.format}
                          size={26}
                        />
                        <div className="min-w-0">
                          <Link
                            href={`/documentos/${d.id}`}
                            className="font-medium text-[14px] text-ink after:absolute after:inset-0 group-hover:underline"
                          >
                            {docKind(d.filename).label}{" "}
                            <span className="text-ink-soft">v{d.version}</span>
                          </Link>
                          <p className="truncate text-[12px] text-ink-faint">
                            {d.filename}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 text-[13px] text-ink-soft tabular-nums">
                      {period(d)}
                    </td>
                    <td className="px-3">
                      <Status v={vigenciaOf(d, today)} />
                    </td>
                    <td className="px-3 text-[13px] text-ink-soft tabular-nums">
                      {size(d.sizeBytes)}
                    </td>
                    <td className="px-3 text-[13px] text-ink-soft tabular-nums">
                      {dateBR(d.createdAt)}
                    </td>
                    <td className="relative z-10 pr-4">
                      <Menu doc={d} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ul className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5 xl:grid-cols-3">
            {visible.map((d, i) => (
              <li
                key={d.id}
                className="relative flex flex-col rounded-[14px] border border-border bg-surface p-4 transition-colors hover:border-border-strong"
                style={{
                  animation: `rise 420ms var(--ease-out) ${i * 30}ms both`,
                }}
              >
                <div className="flex items-start justify-between">
                  <FileIcon filename={d.filename} format={d.format} size={32} />
                  <div className="relative z-10">
                    <Menu doc={d} />
                  </div>
                </div>
                <Link
                  href={`/documentos/${d.id}`}
                  className="mt-3 font-medium text-[14.5px] text-ink after:absolute after:inset-0 hover:underline"
                >
                  {docKind(d.filename).label}{" "}
                  <span className="text-ink-soft">v{d.version}</span>
                </Link>
                <p className="mt-0.5 text-[12.5px] text-ink-soft tabular-nums">
                  Vale {period(d)}
                </p>
                <div className="mt-4 flex items-center justify-between">
                  <Status v={vigenciaOf(d, today)} />
                  <span className="text-[12px] text-ink-faint">
                    {size(d.sizeBytes)}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
