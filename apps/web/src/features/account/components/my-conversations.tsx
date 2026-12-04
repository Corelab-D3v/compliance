"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import {
  TeamReplyBubble,
  TeamWaiting,
} from "@/features/assistant/components/team-reply";
import type { ConversationSummary } from "@/features/assistant/types";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { dateBR, timeBR } from "@/lib/format";
import { loadMyConversation, type MyConversation } from "../services/me.action";

const ACTION: Record<string, string> = {
  responder: "Respondeu",
  abster_e_encaminhar: "Encaminhou à equipe",
  manter_fontes: "Recusou",
  conversar: "Conversa",
};

function Row({ c }: { c: ConversationSummary }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<MyConversation | null | undefined>();
  const [loading, start] = useTransition();

  function toggle() {
    const next = !open;
    setOpen(next);
    if (next && data === undefined)
      start(async () =>
        setData(await withSession(() => loadMyConversation(c.id))),
      );
  }

  return (
    <li className="border-border border-b last:border-b-0">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-surface-2"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium text-[14.5px] text-ink">
            {c.firstQuestion}
          </span>
          <span className="mt-0.5 block text-[12.5px] text-ink-faint">
            {dateBR(c.lastAt)} às {timeBR(c.lastAt)} ·{" "}
            {c.turns === 1 ? "1 pergunta" : `${c.turns} perguntas`}
          </span>
        </span>
        <Icon
          name="chevronDown"
          size={16}
          className={cn(
            "shrink-0 text-ink-faint transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>
      {open ? (
        <div className="animate-[fade-in_250ms_var(--ease-out)_both] px-5 pb-5">
          {loading || data === undefined ? (
            <p className="text-[13px] text-ink-faint">Carregando…</p>
          ) : !data ? (
            <p className="text-[13px] text-danger">
              Não consegui abrir esta conversa agora.
            </p>
          ) : (
            <ol className="space-y-4 border-border border-l-2 pl-4">
              {data.turns.map((t) => {
                const reply = data.teamReplies.find(
                  (r) => r.interactionId === t.id,
                );
                return (
                  <li key={t.id}>
                    <p className="font-medium text-[14px] text-ink">
                      {t.question}
                    </p>
                    <p className="mt-1 whitespace-pre-line text-[13.5px] text-ink-soft leading-relaxed">
                      {t.answer}
                    </p>
                    <p className="mt-1.5 text-[12px] text-ink-faint">
                      {ACTION[t.action] ?? t.action}
                      {t.sources.length
                        ? ` · ${t.sources.length === 1 ? "1 fonte" : `${t.sources.length} fontes`}`
                        : ""}
                    </p>
                    {reply?.status === "respondida" ? (
                      <TeamReplyBubble reply={reply} className="mt-3" />
                    ) : reply || t.action === "abster_e_encaminhar" ? (
                      <TeamWaiting className="mt-2" />
                    ) : null}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      ) : null}
    </li>
  );
}

export function MyConversations({ items }: { items: ConversationSummary[] }) {
  return (
    <ul className="overflow-hidden rounded-[14px] border border-border bg-surface">
      {items.map((c) => (
        <Row key={c.id} c={c} />
      ))}
    </ul>
  );
}
