"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { DocumentReader } from "@/features/documents/components/document-reader";
import { openCitedDocument } from "@/features/documents/services/documents.action";
import type { OfficialDocumentWithText } from "@/features/documents/types";
import type { Source } from "../types";

/** Gaveta lateral com o documento citado, já rolado até o item. */
export function SourceDrawer({
  source,
  onClose,
}: {
  source: Source | null;
  onClose: () => void;
}) {
  const [doc, setDoc] = useState<OfficialDocumentWithText | null | "loading">(
    "loading",
  );
  const bodyRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!source) return;
    let alive = true;
    setDoc("loading");
    openCitedDocument(source.document, source.version).then((d) => {
      if (!alive) return;
      setDoc(d);
      requestAnimationFrame(() => {
        bodyRef.current
          ?.querySelector(`#item-${CSS.escape(source.item)}`)
          ?.scrollIntoView({ block: "center", behavior: "smooth" });
      });
    });
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      alive = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [source, onClose]);

  if (!source) return null;

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Fechar documento"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 animate-fade bg-scrim"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Documento citado"
        className="absolute inset-x-0 bottom-0 flex h-[86dvh] animate-[sheet-up_420ms_var(--ease-drawer)_both] flex-col rounded-t-[22px] bg-surface sm:inset-y-3 sm:right-3 sm:left-auto sm:h-auto sm:w-[min(560px,calc(100vw-24px))] sm:animate-[drawer-in_460ms_var(--ease-drawer)_both] sm:rounded-[22px]"
      >
        <div className="flex items-center justify-between gap-3 border-border border-b px-5 py-4">
          <p className="flex items-center gap-2 text-[13.5px] text-ink">
            <Icon name="docs" size={17} className="text-file-md" />
            {source.document} · §{source.item}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-surface-2 pointer-coarse:size-11"
          >
            <Icon name="close" size={18} />
          </button>
        </div>
        <div ref={bodyRef} className="min-h-0 flex-1 overflow-y-auto px-6 py-5">
          {doc === "loading" ? (
            <div className="space-y-3" aria-busy="true">
              <div className="h-4 w-1/3 animate-pulse rounded bg-surface-3" />
              <div className="h-7 w-2/3 animate-pulse rounded bg-surface-3" />
              <div className="h-24 animate-pulse rounded-[12px] bg-surface-2" />
            </div>
          ) : doc ? (
            <>
              <DocumentReader doc={doc} highlightItem={source.item} compact />
              <Link
                href={`/documentos/${doc.id}`}
                className="mt-6 inline-flex items-center gap-1.5 text-[13.5px] text-teal hover:underline pointer-coarse:min-h-11"
              >
                Abrir o documento inteiro <Icon name="arrowRight" size={14} />
              </Link>
            </>
          ) : (
            <div>
              <p className="text-ink-soft">
                Não consegui abrir o documento agora. O trecho citado foi:
              </p>
              <blockquote className="mt-3 rounded-[12px] bg-orange-soft px-4 py-3 text-[14.5px] text-ink">
                {source.excerpt}
              </blockquote>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
