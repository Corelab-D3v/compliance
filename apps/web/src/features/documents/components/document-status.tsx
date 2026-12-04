"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import { outlineButton } from "@/components/ui/page-header";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { setDocumentActive } from "../services/document-status.action";

/** Tira uma versão das respostas da Lina (ou devolve). Desativar pede confirmação na própria tela. */
export function DocumentStatus({
  id,
  active,
}: {
  id: string;
  active: boolean;
}) {
  const router = useRouter();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const run = (next: boolean) =>
    start(async () => {
      setError(null);
      const res = await withSession(() => setDocumentActive(id, next));
      if (!res.ok) return setError(res.message);
      setConfirm(false);
      router.refresh();
    });

  if (!active) {
    return (
      <div className="mt-2">
        <button
          type="button"
          onClick={() => run(true)}
          disabled={pending}
          className={cn(
            outlineButton,
            "w-full justify-center disabled:cursor-default",
          )}
        >
          <Icon name="refresh" size={16} />
          {pending ? "Reativando…" : "Reativar versão"}
        </button>
        <p className="mt-2 text-[12px] text-ink-soft">
          Desativada: a Lina não usa esta versão nas respostas.
        </p>
        {error ? (
          <p className="mt-1.5 text-[12px] text-danger">{error}</p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-2">
      {confirm ? (
        <div className="animate-fade rounded-[12px] bg-orange-soft p-3">
          <p className="text-[12.5px] text-ink leading-snug">
            A Lina deixa de usar esta versão nas respostas. Dá para reativar
            depois.
          </p>
          <div className="mt-2.5 flex gap-2">
            <button
              type="button"
              onClick={() => run(false)}
              disabled={pending}
              className="h-9 flex-1 rounded-full bg-orange text-[13px] text-on-accent transition-transform active:scale-[0.97] disabled:cursor-default"
            >
              {pending ? "Desativando…" : "Desativar"}
            </button>
            <button
              type="button"
              onClick={() => setConfirm(false)}
              disabled={pending}
              className="h-9 flex-1 rounded-full border border-border bg-surface text-[13px] text-ink hover:bg-surface-2"
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setConfirm(true)}
          className="h-10 w-full rounded-full text-[13.5px] text-ink-soft hover:bg-surface-2 hover:text-ink"
        >
          Desativar versão
        </button>
      )}
      {error ? <p className="mt-1.5 text-[12px] text-danger">{error}</p> : null}
    </div>
  );
}
