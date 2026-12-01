"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { useLinaChat } from "../hooks/use-lina-chat";
import { morph, navigateWithMorph } from "../lib/morph";
import type { Source } from "../types";
import { ChatThread, LinaBubble, Sugestoes } from "./chat-thread";
import { Composer } from "./composer";
import { LinaHeader } from "./lina-header";
import { SourceDrawer } from "./source-drawer";

const SUGESTOES = [
  "Resumir o regulamento",
  "Explicar a tabela de taxas",
  "Verificar o prazo de resgate",
  "Quais as regras de cadastro?",
];

export type LinaSuggestion = {
  icon: IconName;
  title: string;
  body: string;
  href: string;
  cta: string;
  tone?: "orange" | "teal" | "danger";
};

/** A prévia da Lina no início. Ao perguntar, o painel se expande na página do chat. */
export function ChatPanel({
  open = true,
  onClose,
  suggestions = [],
}: {
  open?: boolean;
  onClose?: () => void;
  suggestions?: LinaSuggestion[];
}) {
  const { turns, ask, busy } = useLinaChat();
  const router = useRouter();
  const [cited, setCited] = useState<Source | null>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  const expand = () => navigateWithMorph(router, "/chat", "#lina-chat-page");
  const send = (q: string) => {
    if (ask(q)) expand();
  };

  useEffect(() => {
    if (turns.length)
      bodyRef.current?.scrollTo({
        top: bodyRef.current.scrollHeight,
        behavior: "smooth",
      });
  }, [turns]);

  return (
    <aside
      id="painel-lina"
      aria-label="Conversa com a Lina"
      inert={!open}
      style={morph("lina-chat", "lina-morph")}
      className={cn(
        "card flex min-w-0 flex-col overflow-hidden transition-opacity duration-200 xl:sticky xl:top-[80px] xl:mt-4 xl:h-[calc(100dvh/var(--zoom,1)-104px)] xl:min-h-[600px]",
        !open && "max-xl:hidden xl:pointer-events-none xl:opacity-0",
      )}
    >
      <LinaHeader>
        <button
          type="button"
          onClick={onClose}
          aria-label="Recolher a Lina"
          aria-controls="painel-lina"
          title="Recolher"
          className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
        >
          <Icon name="minus" size={17} />
        </button>
        <a
          href="/chat"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey || e.shiftKey) return;
            e.preventDefault();
            expand();
          }}
          aria-label="Abrir o chat completo"
          title="Expandir"
          className="grid size-8 place-items-center rounded-full hover:bg-surface-2"
        >
          <Icon name="arrowUpRight" size={16} />
        </a>
      </LinaHeader>

      <div className="flex min-h-0 flex-1 flex-col">
        <div
          ref={bodyRef}
          className={cn(
            "min-h-0 overflow-y-auto px-6 pb-4",
            turns.length ? "flex-1" : "shrink-0",
          )}
        >
          <div style={morph("lina-hello", "lina-part")}>
            <LinaBubble avatar={38}>
              Olá! <span aria-hidden="true">👋</span>
              <br />
              Como posso te ajudar hoje?
            </LinaBubble>
          </div>
          {turns.length === 0 ? (
            <div className="mt-4 pl-[50px]">
              <Sugestoes items={SUGESTOES} onPick={send} disabled={busy} icon />
            </div>
          ) : (
            <div className="mt-5">
              <ChatThread
                turns={turns}
                onCite={setCited}
                onRetry={(t) => ask(t.question, t.referenceDate)}
                compact
              />
            </div>
          )}
        </div>

        {turns.length === 0 && suggestions.length > 0 ? (
          <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-2">
            <div className="mt-2 border-border border-t pt-4">
              <p className="text-[11px] text-ink-faint uppercase tracking-[0.12em]">
                Separei o que precisa de você
              </p>
              <ul className="mt-2.5 space-y-2">
                {suggestions.map((x, i) => (
                  <li
                    key={x.title}
                    style={{
                      animation: `rise 420ms var(--ease-out) ${120 + i * 60}ms both`,
                    }}
                  >
                    <Link
                      href={x.href}
                      className="group flex gap-3 rounded-[14px] border border-border bg-surface p-3 transition-colors hover:border-border-strong hover:bg-surface-2/60"
                    >
                      <span
                        className={cn(
                          "grid size-8 shrink-0 place-items-center rounded-[9px]",
                          x.tone === "danger"
                            ? "bg-pill-orange text-danger"
                            : x.tone === "orange"
                              ? "bg-pill-orange text-pill-orange-ink"
                              : "bg-teal-soft text-teal",
                        )}
                      >
                        <Icon name={x.icon} size={16} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-[13.5px] text-ink leading-snug">
                          {x.title}
                        </span>
                        <span className="mt-0.5 block text-[12.5px] text-ink-soft leading-snug">
                          {x.body}
                        </span>
                        <span className="mt-1.5 inline-flex items-center gap-1 text-[12.5px] text-teal">
                          {x.cta}
                          <Icon
                            name="arrowRight"
                            size={13}
                            className="transition-transform duration-150 group-hover:translate-x-0.5"
                          />
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : turns.length === 0 ? (
          <div className="flex-1" />
        ) : null}

        <div className="px-5 pt-3 pb-4">
          <div style={morph("lina-composer", "lina-part")}>
            <Composer onSend={send} busy={busy} />
          </div>
          <p className="mt-2.5 flex items-center justify-center gap-1.5 text-[11.5px] text-ink-soft">
            <Icon name="info" size={14} />
            Fontes e referências são exibidas nas respostas.
          </p>
        </div>
      </div>
      <SourceDrawer source={cited} onClose={() => setCited(null)} />
    </aside>
  );
}
