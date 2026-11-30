"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Sparks } from "@/components/ui/illustrations";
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

/** A prévia da Lina no início. Ao perguntar, o painel se expande na página do chat. */
export function ChatPanel({
  open = true,
  onClose,
}: {
  open?: boolean;
  onClose?: () => void;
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
        "card flex min-w-0 flex-col overflow-hidden transition-opacity duration-200 xl:sticky xl:top-6 xl:mt-4 xl:h-[calc(100dvh/var(--zoom,1)-112px)] xl:min-h-[600px]",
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

        {turns.length === 0 ? (
          <div
            className="pointer-events-none relative mx-6 mb-1 min-h-0 flex-1"
            style={{ containerType: "size" }}
            aria-hidden="true"
          >
            <div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-peach/70"
              style={{
                width: "min(100cqw, 86cqh)",
                height: "min(100cqw, 86cqh)",
              }}
            />
            <div
              className="absolute left-1/2 -translate-x-1/2 rounded-[50%] bg-teal-mist"
              style={{
                bottom: "3cqh",
                width: "min(60cqw, 52cqh)",
                height: "8cqh",
              }}
            />
            <Sparks className="absolute top-[6%] right-[6%]" />
            <Image
              src="/lina/ola.webp"
              alt=""
              width={300}
              height={450}
              className="absolute inset-x-0 mx-auto w-auto animate-rise object-contain"
              style={{ top: "4cqh", height: "90cqh" }}
            />
          </div>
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
