"use client";

import { useState, useTransition } from "react";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Icon } from "@/components/ui/icon";
import { Switch } from "@/components/ui/switch";
import { withSession } from "@/features/auth/lib/firebase";
import { dateBR } from "@/lib/format";
import { splitMemory } from "../lib/memory-text";
import {
  deleteAllMemories,
  deleteMemory,
  setMemoryEnabled,
} from "../services/memory.action";
import type { MemoryItem, MyMemory } from "../types";

const FIRST = 8;

function MemoryText({ text }: { text: string }) {
  const parts = splitMemory(text);
  if (!parts)
    return (
      <p translate="no" className="text-[14px] text-ink leading-relaxed">
        {text}
      </p>
    );
  return (
    <div className="space-y-1 text-[14px] leading-relaxed">
      <p className="text-ink">
        <span className="text-ink-faint">Você perguntou: </span>
        <span translate="no">{parts.asked}</span>
      </p>
      <p className="line-clamp-3 text-ink-soft">
        <span className="text-ink-faint">A Lina respondeu: </span>
        <span translate="no">{parts.answered}</span>
      </p>
    </div>
  );
}

export function ClientMemory({ initial }: { initial: MyMemory | null }) {
  const [state, setState] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"off" | "all" | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, start] = useTransition();

  if (!state)
    return (
      <p
        role="alert"
        className="rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[14px] text-ink-soft"
      >
        Não consegui carregar a memória agora. Tente de novo em instantes.
      </p>
    );

  const { enabled, items } = state;

  function toggle(next: boolean) {
    // Desligar apaga tudo: pede confirmação quando há o que apagar
    if (!next && items.length > 0) {
      setConfirm("off");
      return;
    }
    apply(next);
  }

  function apply(next: boolean) {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await withSession(() => setMemoryEnabled(next));
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setState({ enabled: r.enabled, items: r.enabled ? items : [] });
      setNotice(
        r.enabled
          ? "Memória ligada. A partir da próxima pergunta, a Lina guarda um resumo aqui."
          : "Memória desligada. Apagamos tudo o que estava guardado.",
      );
    });
  }

  function eraseAll() {
    setError(null);
    setNotice(null);
    start(async () => {
      const r = await withSession(deleteAllMemories);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setState({ enabled, items: [] });
      setNotice(
        "Apagamos tudo o que a Lina lembrava. A memória continua ligada.",
      );
    });
  }

  function eraseOne(item: MemoryItem) {
    setError(null);
    setNotice(null);
    setRemoving(item.id);
    start(async () => {
      const r = await withSession(() => deleteMemory(item.id));
      setRemoving(null);
      if (!r.ok) {
        setError(r.message);
        return;
      }
      setState((s) =>
        s ? { ...s, items: s.items.filter((m) => m.id !== item.id) } : s,
      );
      setNotice("Memória apagada.");
    });
  }

  const visible = showAll ? items : items.slice(0, FIRST);

  return (
    <>
      <div className="divide-y divide-border rounded-[14px] border border-border bg-surface">
        <div className="flex items-start justify-between gap-4 px-5 py-4">
          <div className="min-w-0">
            <p
              id="memory-switch-label"
              className="font-medium text-[14.5px] text-ink"
            >
              Lembrar das minhas conversas
            </p>
            <p className="mt-0.5 max-w-[60ch] text-[13px] text-ink-soft leading-relaxed">
              Vem ligada: a Lina guarda um resumo curto de cada pergunta que
              você faz logado e pode retomar isso numa conversa nova. CPF,
              e-mail e telefone saem mascarados, e nada do que está nos seus
              arquivos é guardado. Desligar apaga tudo.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2 pt-0.5">
            {busy && !removing ? (
              <span
                aria-hidden
                className="size-3.5 animate-spin rounded-full border-2 border-border-strong border-t-teal"
              />
            ) : null}
            <Switch
              on={enabled}
              onChange={toggle}
              disabled={busy}
              label="Lembrar das minhas conversas"
            />
          </div>
        </div>

        {error || notice ? (
          <p
            role={error ? "alert" : "status"}
            className={
              error
                ? "px-5 py-3 text-[13px] text-danger"
                : "bg-teal-soft/50 px-5 py-3 text-[13px] text-ink"
            }
          >
            {error ?? notice}
          </p>
        ) : null}

        {enabled ? (
          <div>
            <div className="flex items-baseline justify-between gap-4 px-5 pt-4 pb-2">
              <p className="flex flex-wrap items-baseline gap-x-2 font-medium text-[14px] text-ink">
                O que a Lina lembra
                {items.length > 0 ? (
                  <span className="whitespace-nowrap font-normal text-[13px] text-ink-faint tabular-nums">
                    {items.length === 1
                      ? "1 memória"
                      : `${items.length} memórias`}
                  </span>
                ) : null}
              </p>
              {items.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setConfirm("all")}
                  disabled={busy}
                  className="inline-flex h-8 shrink-0 items-center rounded-full px-3 font-medium text-[13px] text-danger transition-colors hover:bg-danger/10 focus-visible:outline-2 focus-visible:outline-danger focus-visible:outline-offset-2 disabled:opacity-50"
                >
                  Apagar tudo
                </button>
              ) : null}
            </div>
            {items.length === 0 ? (
              <p className="mx-5 mb-4 rounded-[10px] border border-border border-dashed px-4 py-5 text-center text-[13.5px] text-ink-soft">
                Nada guardado ainda. Depois da sua próxima pergunta, o resumo
                aparece aqui.
              </p>
            ) : (
              <ul className="pb-2">
                {visible.map((m) => (
                  <li
                    key={m.id}
                    className="flex items-start gap-3 px-5 py-3 transition-opacity data-[removing=true]:opacity-40"
                    data-removing={removing === m.id}
                  >
                    <div className="min-w-0 flex-1">
                      <MemoryText text={m.text} />
                      <p className="mt-1 text-[12.5px] text-ink-faint tabular-nums">
                        {dateBR(m.createdAt)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => eraseOne(m)}
                      disabled={busy}
                      aria-label={`Apagar a memória de ${dateBR(m.createdAt)}`}
                      title="Apagar esta memória"
                      className="grid size-9 shrink-0 place-items-center rounded-full text-ink-faint transition-colors hover:bg-danger/10 hover:text-danger focus-visible:outline-2 focus-visible:outline-danger focus-visible:outline-offset-2 disabled:opacity-50"
                    >
                      <Icon name="close" size={15} />
                    </button>
                  </li>
                ))}
                {items.length > FIRST ? (
                  <li className="px-5 pt-1 pb-2">
                    <button
                      type="button"
                      onClick={() => setShowAll((v) => !v)}
                      className="text-[13.5px] text-teal hover:underline focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2"
                    >
                      {showAll
                        ? "Mostrar menos"
                        : `Mostrar todas (${items.length})`}
                    </button>
                  </li>
                ) : null}
              </ul>
            )}
          </div>
        ) : null}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        title={
          confirm === "off"
            ? "Desligar e apagar a memória?"
            : "Apagar tudo o que a Lina lembra?"
        }
        confirmLabel={confirm === "off" ? "Desligar e apagar" : "Apagar tudo"}
        onConfirm={() => {
          setConfirm(null);
          if (confirm === "off") apply(false);
          else eraseAll();
        }}
        onClose={() => setConfirm(null)}
      >
        <p>
          {confirm === "off"
            ? "A Lina para de lembrar entre conversas e apaga os resumos guardados. Suas conversas continuam em Minhas conversas."
            : "Os resumos guardados saem para sempre. A memória continua ligada para as próximas perguntas."}
        </p>
      </ConfirmDialog>
    </>
  );
}
