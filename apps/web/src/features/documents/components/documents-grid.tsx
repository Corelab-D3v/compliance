"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Pill, type PillTone } from "@/components/ui/pill";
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

const select =
  "h-10 appearance-none rounded-full border border-border bg-surface-2 pr-9 pl-4 text-[13.5px] text-ink outline-none transition-colors hover:border-border-strong";

function Menu({ doc }: { doc: OfficialDocument }) {
  return (
    <details className="group relative">
      <summary
        aria-label="Mais opções"
        className="grid size-8 cursor-pointer list-none place-items-center rounded-full text-ink-soft hover:bg-surface-2 [&::-webkit-details-marker]:hidden"
      >
        <Icon name="more" size={20} strokeWidth={3} />
      </summary>
      <div className="absolute right-0 bottom-9 z-10 w-52 animate-fade rounded-[12px] border border-border bg-surface p-1.5 shadow-[var(--shadow-card)]">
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

/** Grade de documentos com busca e filtros de tipo e situação. */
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
  const [tipo, setTipo] = useState("todos");
  const [status, setStatus] = useState("todos");

  const tipos = useMemo(
    () => [...new Set(docs.map((d) => docKind(d.filename).label))],
    [docs],
  );
  const visible = docs.filter((d) => {
    const kind = docKind(d.filename).label;
    const st = vigenciaOf(d, today);
    const text = `${d.title} ${d.filename} ${kind}`.toLowerCase();
    return (
      (!q || text.includes(q.toLowerCase())) &&
      (tipo === "todos" || kind === tipo) &&
      (status === "todos" || st === status)
    );
  });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex h-10 min-w-[220px] flex-1 items-center gap-2.5 rounded-full border border-border bg-surface-2 px-4 sm:max-w-[300px]">
          <Icon name="search" size={16} className="text-ink-soft" />
          <span className="sr-only">Buscar documentos</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Buscar documentos…"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-soft"
          />
        </label>
        <div className="relative">
          <select
            aria-label="Tipo de documento"
            value={tipo}
            onChange={(e) => setTipo(e.target.value)}
            className={select}
          >
            <option value="todos">Todos os tipos</option>
            {tipos.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
          <Icon
            name="chevronDown"
            size={15}
            className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-soft"
          />
        </div>
        <div className="relative">
          <select
            aria-label="Situação"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className={select}
          >
            <option value="todos">Todos os status</option>
            {Object.entries(SITUACAO).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>
          <Icon
            name="chevronDown"
            size={15}
            className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-ink-soft"
          />
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="mt-10 text-center text-ink-soft">
          Nenhum documento com esses filtros.
        </p>
      ) : (
        <ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((d, i) => {
            const st = SITUACAO[vigenciaOf(d, today)];
            return (
              <li
                key={d.id}
                className="card relative flex flex-col p-5"
                style={{
                  animation: `rise 460ms var(--ease-out) ${i * 40}ms both`,
                }}
              >
                <FileIcon filename={d.filename} format={d.format} />
                <Link
                  href={`/documentos/${d.id}`}
                  className="mt-3 font-semibold text-[15px] text-ink leading-snug after:absolute after:inset-0 hover:underline"
                >
                  {docKind(d.filename).label} v{d.version}
                </Link>
                <p className="mt-1 text-[12.5px] text-ink-soft">
                  Atualizado em {dateBR(d.createdAt)}
                </p>
                <p className="text-[12.5px] text-ink-soft">
                  Vale{" "}
                  {d.validTo
                    ? `de ${dateBR(`${d.validFrom}T12:00:00Z`)} a ${dateBR(`${d.validTo}T12:00:00Z`)}`
                    : `desde ${dateBR(`${d.validFrom}T12:00:00Z`)}`}
                </p>
                <div className="relative z-10 mt-auto flex items-center justify-between pt-4">
                  <Pill tone={st.tone}>
                    <span className="size-1.5 rounded-full bg-current" />
                    {st.label}
                  </Pill>
                  <Menu doc={d} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
