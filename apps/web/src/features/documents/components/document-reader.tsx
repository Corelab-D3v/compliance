import { cn } from "@/lib/cn";
import { docKind, parseDoc } from "@/lib/documents";
import { dmy } from "@/lib/vigencia";
import type { OfficialDocumentWithText } from "../types";

type DocumentReaderProps = {
  doc: OfficialDocumentWithText;
  highlightItem?: string;
  compact?: boolean;
};

/** O documento oficial em leitura: itens numerados e o trecho citado em destaque. */
export function DocumentReader({
  doc,
  highlightItem,
  compact,
}: DocumentReaderProps) {
  const parsed = parseDoc(doc.text);
  const kind = docKind(doc.filename);

  return (
    <article>
      <header className="border-border border-b pb-4">
        <p className="text-[12px] text-ink-soft">
          {kind.label} · versão {doc.version} ·{" "}
          {doc.validTo
            ? `de ${dmy(doc.validFrom)} a ${dmy(doc.validTo)}`
            : `desde ${dmy(doc.validFrom)}`}
        </p>
        <h2
          className={cn(
            "serif mt-1 text-ink leading-tight",
            compact ? "text-[21px]" : "text-[28px]",
          )}
        >
          {parsed.title}
        </h2>
        {parsed.header ? (
          <p className="mt-2 text-[13.5px] text-ink-soft leading-relaxed">
            {parsed.header}
          </p>
        ) : null}
      </header>

      <ol className="mt-5 space-y-4">
        {parsed.items.map((it) => {
          const hit = it.item === highlightItem;
          return (
            <li
              key={`${it.item}-${it.heading}`}
              id={`item-${it.item}`}
              className={cn(
                "grid scroll-mt-24 grid-cols-[48px_1fr] gap-x-3 rounded-[12px] transition-colors",
                hit && "-mx-3 bg-orange-soft px-3 py-3",
              )}
            >
              <span
                className={cn(
                  "pt-0.5 font-medium text-[13px] tabular-nums",
                  hit ? "text-orange-strong" : "text-ink-soft",
                )}
              >
                §{it.item}
              </span>
              <div>
                <p className="font-semibold text-[14.5px] text-ink">
                  {it.heading}
                </p>
                <p className="mt-1 text-[14.5px] text-ink/85 leading-relaxed">
                  {it.body}
                </p>
                {hit ? (
                  <p className="mt-2 text-[12.5px] text-orange-strong">
                    Trecho citado pela Lina
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </article>
  );
}
