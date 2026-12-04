"use client";

import { useLayoutEffect, useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { dmyDate, VigenciaRuler } from "@/components/ui/vigencia-ruler";
import { cn } from "@/lib/cn";
import { parseSections } from "@/lib/sections";
import type { CorpusDoc, Source } from "../types";

const shortTitle = (t: string) => t.replace(/\s+—.*$/, "");

function Highlight({ text, excerpt }: { text: string; excerpt: string }) {
  const needle = excerpt.trim().replace(/^[“"]|[”"]$/g, "");
  const at = needle ? text.indexOf(needle) : -1;
  if (at < 0) return <mark className="hl-mark">{text}</mark>;
  return (
    <>
      {text.slice(0, at)}
      <mark className="hl-mark">{needle}</mark>
      {text.slice(at + needle.length)}
    </>
  );
}

const SKELETON = [92, 78, 85, 40, 0, 88, 70, 82, 55];

function Searching() {
  return (
    <div className="flex h-full flex-col px-5 py-6" aria-busy="true">
      <p className="flex items-center gap-2 text-[13px] text-ink-soft">
        <span className="size-3 animate-spin rounded-full border-2 border-teal/25 border-t-teal" />
        Procurando o trecho nos documentos…
      </p>
      <div className="mt-5 flex-1 rounded-[8px] border border-border bg-surface px-7 py-7">
        {SKELETON.map((w, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas
            key={i}
            className="doc-skeleton mb-3 h-2.5 rounded-full bg-surface-3"
            style={{ width: `${w}%`, animationDelay: `${i * 70}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

function CollapseButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Recolher a prévia (Ctrl+.)"
      className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
    >
      <Icon name="panelRight" size={17} />
      <span className="sr-only">Recolher a prévia do documento</span>
    </button>
  );
}

export function SourceBrowser({
  source,
  corpus,
  date,
  onOpenFull,
  onCollapse,
  className,
}: {
  onCollapse?: () => void;
  source?: Source;
  corpus: CorpusDoc[];
  date: string;
  onOpenFull: (s: Source) => void;
  className?: string;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const doc = source
    ? corpus.find(
        (d) => d.filename === source.document && d.version === source.version,
      )
    : undefined;
  const family = doc
    ? corpus
        .filter((d) => shortTitle(d.title) === shortTitle(doc.title))
        .toSorted((a, b) => a.validFrom.localeCompare(b.validFrom))
    : [];
  const sections = doc ? parseSections(doc.text) : [];
  const key = source
    ? `${source.document}@${source.version}#${source.item}`
    : "";

  const docId = doc ? `${doc.filename}@${doc.version}` : "";
  const lastDoc = useRef("");

  // biome-ignore lint/correctness/useExhaustiveDependencies: só quando muda a fonte
  useLayoutEffect(() => {
    const body = bodyRef.current;
    const el = body?.querySelector<HTMLElement>("[data-cited]");
    if (!body || !el) return;
    const b = body.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const top =
      r.top - b.top + body.scrollTop - (body.clientHeight - r.height) / 2;
    const same = lastDoc.current === docId;
    lastDoc.current = docId;
    body.scrollTo({
      top: Math.max(0, top),
      behavior: same ? "smooth" : "instant",
    });
  }, [key]);

  return (
    <aside
      aria-label="Documento citado"
      className={cn("relative flex min-h-0 flex-col bg-surface-2", className)}
    >
      {onCollapse && !(source && doc) ? (
        <span className="absolute top-3 right-3 z-10">
          <CollapseButton onClick={onCollapse} />
        </span>
      ) : null}
      {source && doc ? (
        <div key={docId} className="doc-in flex min-h-0 flex-1 flex-col">
          <header className="border-border border-b bg-surface px-5 pt-4 pb-3.5">
            <div className="flex items-start justify-between gap-1">
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-semibold text-[15px] text-ink">
                  <Icon name="docs" size={16} className="shrink-0 text-teal" />
                  {shortTitle(doc.title)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenFull(source)}
                title="Abrir o documento"
                className="grid size-8 shrink-0 place-items-center rounded-[8px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
              >
                <Icon name="external" size={16} />
                <span className="sr-only">Abrir o documento</span>
              </button>
              {onCollapse ? <CollapseButton onClick={onCollapse} /> : null}
            </div>
            <p className="mt-1 text-[13px] text-ink-soft">
              Versão {doc.version} · em vigor de {dmyDate(doc.validFrom)}{" "}
              {doc.validTo ? `a ${dmyDate(doc.validTo)}` : "em diante"}
            </p>
            <VigenciaRuler
              versions={family.map((d) => ({
                id: `${d.filename}@${d.version}`,
                version: d.version,
                validFrom: d.validFrom,
                validTo: d.validTo,
              }))}
              date={date}
              today={date}
              size="sm"
              className="mt-3"
            />
          </header>
          <div
            ref={bodyRef}
            className="min-h-0 flex-1 overflow-y-auto px-5 py-6"
          >
            <article className="rounded-[8px] border border-border bg-surface px-7 py-7 shadow-[0_1px_3px_rgb(0_0_0/0.04)]">
              <ol className="space-y-4">
                {sections.map((s) => {
                  const cited =
                    s.heading === source.item ||
                    s.heading.startsWith(`${source.item} `);
                  return (
                    <li
                      key={s.heading}
                      data-cited={cited || undefined}
                      className={cn("relative", !cited && "opacity-60")}
                    >
                      <p
                        className={cn(
                          "font-semibold text-[13.5px]",
                          cited ? "text-teal" : "text-ink",
                        )}
                      >
                        {s.heading}
                      </p>
                      <p className="mt-1 text-[14px] text-ink-soft leading-relaxed">
                        {cited ? (
                          <Highlight text={s.text} excerpt={source.excerpt} />
                        ) : (
                          s.text
                        )}
                      </p>
                    </li>
                  );
                })}
              </ol>
            </article>
          </div>
        </div>
      ) : source && corpus.length ? (
        // Fonte fora do corpus carregado: sem prévia, mas o documento ainda abre
        <p className="px-5 py-6 text-[13.5px] text-ink-soft">
          Sem prévia deste documento.{" "}
          <button
            type="button"
            onClick={() => onOpenFull(source)}
            className="text-teal underline-offset-2 hover:underline"
          >
            Abrir o documento
          </button>
        </p>
      ) : (
        // Buscando a resposta, ou o corpus ainda carregando
        <Searching />
      )}
    </aside>
  );
}
