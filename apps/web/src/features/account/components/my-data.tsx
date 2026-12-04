"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import {
  loadAuth,
  pushSession,
  withSession,
} from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { deleteMyData } from "../services/me.action";

const WORD = "APAGAR";

export function MyData() {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, start] = useTransition();

  function erase() {
    setError(null);
    start(async () => {
      const r = await withSession(deleteMyData);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      const auth = await loadAuth();
      const m = await import("firebase/auth");
      if (auth?.currentUser)
        await m.deleteUser(auth.currentUser).catch(() => m.signOut(auth));
      await pushSession(null);
      setDone(
        `Pronto. Apagamos ${r.interactions === 1 ? "1 pergunta" : `${r.interactions} perguntas`} e ${r.files === 1 ? "1 arquivo" : `${r.files} arquivos`}, e sua conta foi encerrada.`,
      );
      router.refresh();
    });
  }

  if (done)
    return (
      <p
        role="status"
        className="rounded-[14px] border border-border bg-teal-soft/50 px-5 py-4 text-[14px] text-ink"
      >
        {done}
      </p>
    );

  return (
    <div className="divide-y divide-border rounded-[14px] border border-border bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
        <div className="min-w-0">
          <p className="font-medium text-[14.5px] text-ink">
            Baixar meus dados
          </p>
          <p className="mt-0.5 text-[13px] text-ink-soft">
            Um arquivo com todas as suas perguntas, respostas, encaminhamentos,
            arquivos enviados e o que a Lina lembra.
          </p>
        </div>
        <a
          href="/api/me/export"
          className="inline-flex h-9 items-center gap-2 rounded-full border border-border-strong bg-surface px-4 font-medium text-[13.5px] text-ink transition-colors hover:bg-surface-2"
        >
          <Icon name="download" size={15} /> Baixar
        </a>
      </div>

      <div className="px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="font-medium text-[14.5px] text-ink">
              Apagar meus dados e a conta
            </p>
            <p className="mt-0.5 text-[13px] text-ink-soft">
              Apaga suas conversas, encaminhamentos, arquivos e memórias, e
              encerra a conta. Não dá para desfazer.
            </p>
          </div>
          {!confirming ? (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="inline-flex h-9 items-center rounded-full px-4 font-medium text-[13.5px] text-danger transition-colors hover:bg-danger/10"
            >
              Apagar…
            </button>
          ) : null}
        </div>
        {confirming ? (
          <div className="mt-4 animate-[fade-in_250ms_var(--ease-out)_both] rounded-[10px] bg-danger/5 p-4">
            <label className="block text-[13px] text-ink">
              Para confirmar, escreva <strong>{WORD}</strong>
              <input
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
                className="mt-2 h-10 w-full max-w-[260px] rounded-[8px] border border-border-strong bg-surface px-3 text-[14px] text-ink outline-none focus:border-danger"
              />
            </label>
            {error ? (
              <p role="alert" className="mt-2 text-[13px] text-danger">
                {error}
              </p>
            ) : null}
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={erase}
                disabled={typed.trim().toUpperCase() !== WORD || busy}
                className={cn(
                  "inline-flex h-9 items-center gap-2 rounded-full bg-danger px-4 font-medium text-[13.5px] text-on-accent transition-opacity disabled:opacity-40",
                )}
              >
                {busy ? (
                  <span className="size-3.5 animate-spin rounded-full border-2 border-on-accent/40 border-t-on-accent" />
                ) : null}
                Apagar para sempre
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirming(false);
                  setTyped("");
                  setError(null);
                }}
                className="h-9 rounded-full px-4 text-[13.5px] text-ink-soft hover:bg-surface-3 hover:text-ink"
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
