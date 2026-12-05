"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { solidButton } from "@/components/ui/page-header";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { type UploadState, uploadDocument } from "../services/upload.action";

const EXIGENCIAS = [
  "Título com a marca FICTÍCIO",
  "Linha “Versão: x.y”",
  "Vigência: a partir de dd/mm/aaaa",
  "Itens numerados (## 7.2 Resgate)",
];

/** "Upload de documento": abre um diálogo; a API valida, versiona e avisa a Lina para reindexar. */
export function UploadButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [state, action, pending] = useActionState<UploadState, FormData>(
    (prev, form) => withSession(() => uploadDocument(prev, form)),
    { status: "idle" },
  );
  const [fileName, setFileName] = useState<string>();
  const [over, setOver] = useState(false);

  useEffect(() => {
    if (state.status === "success") setFileName(undefined);
  }, [state]);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={solidButton}
      >
        <Icon name="upload" size={16} /> Enviar nova versão
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="upload-titulo"
        className="m-auto w-[min(480px,calc(100vw-32px))] rounded-[14px] border border-border bg-surface p-0 text-ink shadow-[0_30px_60px_-30px_rgb(11_46_39/0.45)] backdrop:bg-scrim open:animate-rise open:backdrop:animate-fade"
      >
        <form action={action} className="p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="upload-titulo" className="font-semibold text-[18px]">
                Enviar nova versão
              </h2>
              <p className="mt-1 text-[13.5px] text-ink-soft">
                Versão nova encerra a anterior de mesmo título. Nada é apagado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              aria-label="Fechar"
              className="grid size-9 place-items-center rounded-full text-ink-soft hover:bg-surface-2"
            >
              <Icon name="close" size={18} />
            </button>
          </div>

          <label
            onDragOver={(e) => {
              e.preventDefault();
              setOver(true);
            }}
            onDragLeave={() => setOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setOver(false);
              const f = e.dataTransfer.files[0];
              if (f && inputRef.current) {
                const dt = new DataTransfer();
                dt.items.add(f);
                inputRef.current.files = dt.files;
                setFileName(f.name);
              }
            }}
            className={cn(
              "mt-5 flex cursor-pointer flex-col items-center gap-2 rounded-[12px] border border-dashed px-4 py-8 text-center transition-colors",
              over
                ? "border-teal bg-teal-soft/50"
                : "border-border-strong hover:border-teal hover:bg-surface-2/60",
            )}
          >
            <span className="grid size-10 place-items-center rounded-full bg-teal-soft text-teal">
              <Icon name="upload" size={18} />
            </span>
            <span className="font-medium text-[14.5px]">
              {fileName ?? "Arraste o .md ou .pdf aqui"}
            </span>
            <span className="text-[12.5px] text-ink-soft">
              ou clique para escolher · até 10 MB
            </span>
            <input
              ref={inputRef}
              type="file"
              name="file"
              accept=".md,.pdf,text/markdown,application/pdf"
              className="sr-only"
              onChange={(e) => setFileName(e.target.files?.[0]?.name)}
            />
          </label>

          <ul className="mt-4 space-y-1.5 text-[13px] text-ink-soft">
            {EXIGENCIAS.map((r) => (
              <li key={r} className="flex items-center gap-2">
                <Icon name="check" size={15} className="text-success" />
                {r}
              </li>
            ))}
          </ul>

          {state.status !== "idle" ? (
            <p
              role="status"
              className={cn(
                "mt-4 rounded-[10px] px-3.5 py-2.5 text-[13px]",
                state.status === "error"
                  ? "bg-pill-orange text-pill-orange-ink"
                  : "bg-pill-green text-pill-green-ink",
              )}
            >
              {state.message}
            </p>
          ) : null}

          <button
            type="submit"
            disabled={pending || !fileName}
            className={cn(
              solidButton,
              "mt-5 w-full justify-center disabled:opacity-40",
            )}
          >
            {pending ? "Validando…" : "Validar e publicar"}
          </button>
        </form>
      </dialog>
    </>
  );
}
