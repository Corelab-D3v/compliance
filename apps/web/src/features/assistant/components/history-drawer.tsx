"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { dateBR, dayKey, timeBR } from "@/lib/format";
import {
  loadConversation,
  loadConversations,
} from "../services/conversations.action";
import type { Conversation, ConversationSummary } from "../types";

function dayLabel(iso: string) {
  const k = dayKey(iso);
  const now = Date.now();
  if (k === dayKey(new Date(now).toISOString())) return "Hoje";
  if (k === dayKey(new Date(now - 86_400_000).toISOString())) return "Ontem";
  return dateBR(iso);
}

/** Gaveta com as conversas anteriores; escolher uma reabre a conversa no chat. */
export function HistoryDrawer({
  open,
  current,
  onClose,
  onPick,
}: {
  open: boolean;
  current?: string;
  onClose: () => void;
  onPick: (c: Conversation) => void;
}) {
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const more = async (next: number) => {
    setState("loading");
    const res = await loadConversations(next);
    if (!res) return setState("error");
    setItems((prev) => {
      const seen = new Set(prev.map((i) => i.id));
      return [
        ...(next === 1 ? [] : prev),
        ...res.data.filter((i) => next === 1 || !seen.has(i.id)),
      ];
    });
    setPage(next);
    setPages(res.meta.totalPages);
    setState("idle");
  };

  // Sempre recarrega a primeira página ao abrir: a conversa de agora pode ser nova
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega só quando abre
  useEffect(() => {
    if (!open) return;
    setFailed(null);
    more(1);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const pick = async (id: string) => {
    if (opening) return;
    setOpening(id);
    setFailed(null);
    const c = await loadConversation(id);
    setOpening(null);
    if (!c) return setFailed(id);
    onPick(c);
    onClose();
  };

  const groups: { label: string; list: ConversationSummary[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.lastAt);
    const g = groups.at(-1);
    if (g?.label === label) g.list.push(it);
    else groups.push({ label, list: [it] });
  }

  return (
    <div className="fixed inset-0 z-50">
      <button
        type="button"
        aria-label="Fechar conversas"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 animate-fade bg-ink/30"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Conversas anteriores"
        className="absolute inset-x-0 bottom-0 flex h-[86dvh] animate-[sheet-up_420ms_var(--ease-drawer)_both] flex-col rounded-t-[22px] bg-surface sm:inset-y-3 sm:right-3 sm:left-auto sm:h-auto sm:w-[min(420px,calc(100vw-24px))] sm:animate-[drawer-in_460ms_var(--ease-drawer)_both] sm:rounded-[22px]"
      >
        <div className="flex items-start justify-between gap-3 border-border border-b px-5 py-4">
          <div>
            <p className="serif text-[20px] text-ink leading-tight">
              Conversas
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-soft">
              Todas as conversas feitas com a Lina, da mais recente.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="grid size-9 shrink-0 place-items-center rounded-full text-ink-soft hover:bg-surface-2"
          >
            <Icon name="close" size={18} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          {items.length === 0 && state === "loading" ? (
            <div className="space-y-2 px-2" aria-busy="true">
              {[0, 1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-[58px] animate-pulse rounded-[12px] bg-surface-2"
                />
              ))}
            </div>
          ) : items.length === 0 && state === "error" ? (
            <div className="px-3 py-6 text-[14px] text-ink-soft">
              Não consegui carregar as conversas.{" "}
              <button
                type="button"
                onClick={() => more(1)}
                className="text-teal underline-offset-2 hover:underline"
              >
                Tentar de novo
              </button>
            </div>
          ) : items.length === 0 ? (
            <p className="px-3 py-6 text-[14px] text-ink-soft">
              Nenhuma conversa ainda. A primeira pergunta abre uma.
            </p>
          ) : (
            groups.map((g) => (
              <section key={g.label} className="mb-3">
                <h3 className="px-3 pt-2 pb-1.5 font-medium text-[11.5px] text-ink-faint uppercase tracking-[0.06em]">
                  {g.label}
                </h3>
                <ul className="space-y-0.5">
                  {g.list.map((c) => {
                    const active = c.id === current;
                    return (
                      <li key={c.id}>
                        <button
                          type="button"
                          onClick={() => pick(c.id)}
                          aria-current={active ? "true" : undefined}
                          disabled={opening !== null}
                          className={cn(
                            "flex w-full items-start gap-3 rounded-[12px] px-3 py-2.5 text-left transition-colors duration-150 disabled:cursor-default",
                            active ? "bg-teal-soft" : "hover:bg-surface-2",
                          )}
                        >
                          <span
                            className={cn(
                              "mt-0.5 grid size-8 shrink-0 place-items-center rounded-full",
                              active
                                ? "bg-teal-strong text-on-accent dark:bg-teal"
                                : "bg-orange-soft text-orange",
                            )}
                          >
                            {opening === c.id ? (
                              <span className="size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent" />
                            ) : (
                              <Icon name="chat" size={15} />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="line-clamp-2 text-[14px] text-ink leading-snug">
                              {c.firstQuestion}
                            </span>
                            <span className="mt-0.5 block text-[12px] text-ink-soft">
                              {c.turns === 1
                                ? "1 pergunta"
                                : `${c.turns} perguntas`}{" "}
                              · {timeBR(c.lastAt)}
                              {active ? " · aberta agora" : ""}
                            </span>
                            {failed === c.id ? (
                              <span className="mt-1 block text-[12px] text-danger">
                                Não consegui abrir esta conversa.
                              </span>
                            ) : null}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
          {items.length > 0 && page < pages ? (
            <div className="px-3 pt-1 pb-2">
              <button
                type="button"
                onClick={() => more(page + 1)}
                disabled={state === "loading"}
                className="h-10 w-full rounded-full border border-border text-[13.5px] text-ink hover:bg-surface-2 disabled:cursor-default"
              >
                {state === "loading" ? "Carregando…" : "Carregar mais"}
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
