"use client";

import { Icon } from "@/components/ui/icon";
import { dmyDate, VigenciaRuler } from "@/components/ui/vigencia-ruler";
import { cn } from "@/lib/cn";
import { docKind } from "@/lib/documents";
import type { CorpusDoc, Source } from "../types";

const shortTitle = (t: string) => t.replace(/\s+—.*$/, "");

export function ProofCard({
  source,
  corpus,
  date,
  onOpen,
  className,
}: {
  source: Source;
  corpus: CorpusDoc[];
  date: string;
  onOpen: (s: Source) => void;
  className?: string;
}) {
  const own = corpus.find(
    (d) => d.filename === source.document && d.version === source.version,
  );
  const family = own
    ? corpus
        .filter((d) => shortTitle(d.title) === shortTitle(own.title))
        .toSorted((a, b) => a.validFrom.localeCompare(b.validFrom))
    : [];
  const doc = own;
  const title = doc ? shortTitle(doc.title) : docKind(source.document).label;

  return (
    <div
      data-proof
      className={cn(
        "overflow-hidden rounded-[12px] border border-border bg-surface",
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onOpen(source)}
        className="group block w-full text-left transition-colors hover:bg-surface-2"
      >
        <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1 px-4 pt-3.5">
          <div className="min-w-0">
            <p className="eyebrow text-[10px] text-ink-faint">
              Prova da resposta
            </p>
            <p className="mt-1 font-medium text-[14px] text-ink">{title}</p>
          </div>
          <span className="flex shrink-0 items-center gap-1.5 pt-0.5 font-mono text-[11.5px] text-teal">
            v{source.version} · item {source.item}
            <Icon
              name="external"
              size={13}
              className="text-ink-faint transition-colors group-hover:text-teal"
            />
          </span>
        </div>
        {source.excerpt ? (
          <blockquote className="mx-4 mt-3 border-amber border-l-[3px] pl-3 text-[13.5px] text-ink leading-relaxed">
            “{source.excerpt.trim()}”
          </blockquote>
        ) : null}
      </button>
      {doc ? (
        <div className="mt-3 border-border border-t bg-surface-2 px-4 pt-3 pb-2">
          <p className="mb-4 flex flex-wrap justify-between gap-x-3 font-mono text-[11px] text-ink-soft">
            <span>
              vigente de {dmyDate(doc.validFrom)}{" "}
              {doc.validTo ? `a ${dmyDate(doc.validTo)}` : "em diante"}
            </span>
            <span className="text-ink-faint">regras de {dmyDate(date)}</span>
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
          />
        </div>
      ) : (
        <div className="h-3" />
      )}
    </div>
  );
}
