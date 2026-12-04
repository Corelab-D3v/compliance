"use client";

import { useCallback, useEffect, useState } from "react";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { dateBR, dayKey, timeBR } from "@/lib/format";
import { localConversations } from "../lib/local-history";
import {
  loadConversation,
  loadHistory,
} from "../services/conversations.action";
import type { Conversation, ConversationSummary } from "../types";

function dayLabel(iso: string) {
  const k = dayKey(iso);
  const now = Date.now();
  if (k === dayKey(new Date(now).toISOString())) return "Hoje";
  if (k === dayKey(new Date(now - 86_400_000).toISOString())) return "Ontem";
  return dateBR(iso);
}

export function HistoryList({
  current,
  onPick,
  refresh,
  className,
}: {
  current?: string;
  onPick: (c: Conversation) => void;
  refresh?: string | number;
  className?: string;
}) {
  const [items, setItems] = useState<ConversationSummary[]>([]);
  const [page, setPage] = useState(0);
  const [pages, setPages] = useState(1);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [opening, setOpening] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  const more = useCallback(async (next: number) => {
    setState("loading");
    const res = await withSession(() =>
      loadHistory(next, localConversations()),
    );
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
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega quando a conversa de agora muda
  useEffect(() => {
    setFailed(null);
    more(1);
  }, [more, refresh]);

  const pick = async (id: string) => {
    if (opening || id === current) return;
    setOpening(id);
    setFailed(null);
    const c = await withSession(() => loadConversation(id));
    setOpening(null);
    if (!c) return setFailed(id);
    onPick(c);
  };

  const groups: { label: string; list: ConversationSummary[] }[] = [];
  for (const it of items) {
    const label = dayLabel(it.lastAt);
    const g = groups.at(-1);
    if (g?.label === label) g.list.push(it);
    else groups.push({ label, list: [it] });
  }

  if (items.length === 0 && state === "loading")
    return (
      <div className={cn("space-y-1.5", className)} aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <div
            key={i}
            className="h-9 animate-pulse rounded-[8px] bg-surface-3/70"
          />
        ))}
      </div>
    );
  if (items.length === 0 && state === "error")
    return (
      <p className={cn("px-3 text-[13px] text-ink-soft", className)}>
        Não consegui carregar.{" "}
        <button
          type="button"
          onClick={() => more(1)}
          className="text-teal underline-offset-2 hover:underline"
        >
          Tentar de novo
        </button>
      </p>
    );
  if (items.length === 0)
    return (
      <p className={cn("px-3 text-[13px] text-ink-faint", className)}>
        Suas conversas aparecem aqui.
      </p>
    );

  return (
    <div className={className}>
      {groups.map((g) => (
        <section key={g.label} className="mb-3">
          <h3 className="px-3 pb-1 font-medium text-[12px] text-ink-faint">
            {g.label}
          </h3>
          <ul className="space-y-px">
            {g.list.map((c) => {
              const active = c.id === current;
              return (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => pick(c.id)}
                    aria-current={active ? "true" : undefined}
                    disabled={opening !== null}
                    title={`${c.firstQuestion} · ${timeBR(c.lastAt)}`}
                    className={cn(
                      "flex h-9 w-full items-center gap-2 rounded-[8px] px-3 text-left pointer-coarse:h-11 text-[13.5px] transition-colors duration-150 disabled:cursor-default",
                      active
                        ? "bg-surface-3 font-medium text-ink"
                        : "text-ink-soft hover:bg-surface-3/70 hover:text-ink",
                    )}
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {c.firstQuestion}
                    </span>
                    {opening === c.id ? (
                      <span className="size-3 shrink-0 animate-spin rounded-full border-2 border-current border-t-transparent" />
                    ) : null}
                  </button>
                  {failed === c.id ? (
                    <p className="px-3 pb-1 text-[12px] text-danger">
                      Não consegui abrir esta conversa.
                    </p>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {page < pages ? (
        <button
          type="button"
          onClick={() => more(page + 1)}
          disabled={state === "loading"}
          className="mx-3 text-[13px] text-ink-soft hover:text-ink disabled:cursor-default pointer-coarse:min-h-11"
        >
          {state === "loading" ? "Carregando…" : "Ver mais"}
        </button>
      ) : null}
    </div>
  );
}
