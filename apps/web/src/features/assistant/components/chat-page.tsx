"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { LinaFace } from "@/components/ui/lina";
import { cn } from "@/lib/cn";
import { useLinaChat } from "../hooks/use-lina-chat";
import { useCorpus, useStagePref } from "../hooks/use-search-stage";
import { morph, navigateWithMorph } from "../lib/morph";
import { loadConversation } from "../services/conversations.action";
import type { Source, Turn } from "../types";
import { ChatFiles } from "./chat-files";
import { ChatThread, LinaBubble, Sugestoes } from "./chat-thread";
import { Composer } from "./composer";
import { DemoMode } from "./demo-mode";
import { HistoryDrawer } from "./history-drawer";
import { LinaHeader } from "./lina-header";
import { SearchStage } from "./search-stage";
import { SourceDrawer } from "./source-drawer";
import { TryExamples } from "./try-examples";

const SUGESTOES = [
  "Resuma o regulamento",
  "Quais são as taxas?",
  "Posso pedir resgate com 20 dias?",
];

const pill =
  "inline-flex h-9 items-center gap-2 rounded-full border border-border bg-surface px-3.5 text-[13px] text-ink transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.97] max-sm:px-2.5";

function hello() {
  const h = Number(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

/** O chat em tela cheia: é o mesmo painel do início, expandido. */
export function ChatPage() {
  const params = useSearchParams();
  const router = useRouter();
  const {
    turns,
    ask,
    reset,
    open,
    conversationId,
    busy,
    date,
    setDate,
    files,
    attach,
    dismissFile,
    end,
    ending,
    notice,
  } = useLinaChat();
  const [history, setHistory] = useState(false);
  const [demo, setDemo] = useState(false);
  const [animated, setAnimated] = useStagePref();
  const docs = useCorpus();
  const [stage, setStage] = useState<{ id: string; replay: boolean } | null>(
    null,
  );
  const staged = useRef(new Set<string>());
  const stageTurn = stage ? turns.find((t) => t.id === stage.id) : undefined;

  useEffect(() => {
    const last = turns.at(-1);
    if (!animated || docs.length === 0 || !last) return;
    if (last.status !== "pending" || staged.current.has(last.id)) return;
    staged.current.add(last.id);
    setStage({ id: last.id, replay: false });
  }, [turns, animated, docs.length]);

  const replay = useCallback(
    (t: Turn) => docs.length > 0 && setStage({ id: t.id, replay: true }),
    [docs.length],
  );
  const closeStage = useCallback((docked?: boolean) => {
    setStage(null);
    if (docked) return;
    requestAnimationFrame(() =>
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }),
    );
  }, []);
  const [cited, setCited] = useState<Source | null>(null);
  const asked = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);
  const closeHistory = useCallback(() => setHistory(false), []);

  // Links de outras telas chegam com ?q= (e ?data=) e já perguntam; ?c= reabre uma conversa
  useEffect(() => {
    const c = params.get("c");
    if (c && !asked.current) {
      asked.current = true;
      loadConversation(c).then((conv) => conv && open(conv));
      return;
    }
    const q = params.get("q");
    const d = params.get("data");
    if (d) setDate(d);
    if (q && !asked.current) {
      asked.current = true;
      ask(q, d ?? undefined);
    }
  }, [params, ask, setDate, open]);

  useEffect(() => {
    if (turns.length)
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  return (
    <div className="mx-auto flex h-[calc(100dvh-56px)] w-full max-w-[1240px] flex-col px-3 py-3 sm:px-6 sm:py-5 lg:h-[calc(100dvh/var(--zoom,1)-60px)] lg:py-5">
      <section
        id="lina-chat-page"
        aria-label="Conversa com a Lina"
        className="card flex min-h-0 flex-1 flex-col overflow-hidden"
        style={morph("lina-chat", "lina-morph")}
      >
        <LinaHeader>
          <label className={`${pill} cursor-pointer`}>
            <Icon name="calendar" size={15} />
            <span className="text-ink-soft max-sm:hidden">Regras de</span>
            <input
              type="date"
              value={date}
              min="2026-01-01"
              max="2027-12-31"
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="bg-transparent text-ink outline-none"
              aria-label="Data das regras usadas na resposta"
            />
          </label>
          <button
            type="button"
            onClick={() => setAnimated(!animated)}
            aria-pressed={animated}
            aria-label="Animação da busca"
            title={
              animated
                ? "Animação da busca ligada: clique para desligar"
                : "Animação da busca desligada: clique para ligar"
            }
            className={cn(
              pill,
              animated &&
                "border-teal-soft bg-teal-soft text-teal-strong hover:bg-teal-soft",
            )}
          >
            <Icon name="sparkle" size={15} />{" "}
            <span className="max-sm:hidden">Animação</span>
          </button>
          {docs.length > 0 ? (
            <button
              type="button"
              onClick={() => setDemo(true)}
              className={cn(pill, "max-sm:hidden")}
              aria-haspopup="dialog"
              aria-label="Apresentar"
              title="Apresentação: três conversas gravadas, uma de cada desfecho"
            >
              <Icon name="play" size={15} />{" "}
              <span className="max-sm:hidden">Apresentar</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setHistory(true)}
            className={pill}
            aria-haspopup="dialog"
            aria-label="Conversas anteriores"
          >
            <Icon name="history" size={15} />{" "}
            <span className="max-sm:hidden">Conversas</span>
          </button>
          <button
            type="button"
            onClick={reset}
            className={pill}
            aria-label="Novo chat"
          >
            <Icon name="plus" size={15} />{" "}
            <span className="max-sm:hidden">Novo chat</span>
          </button>
          <a
            href="/"
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              navigateWithMorph(router, "/", "#painel-lina");
            }}
            aria-label="Voltar ao início"
            title="Voltar ao início"
            className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
          >
            <Icon name="minus" size={17} />
          </a>
        </LinaHeader>

        {demo ? <DemoMode docs={docs} onClose={() => setDemo(false)} /> : null}
        <div className="relative min-h-0 flex-1 border-border border-t">
          {stage && stageTurn ? (
            <SearchStage
              key={`${stage.id}-${stage.replay}`}
              turn={stageTurn}
              docs={docs}
              replay={stage.replay}
              dock
              onDone={closeStage}
            />
          ) : null}
          <div className="absolute inset-0 overflow-y-auto px-4 py-6 sm:px-6">
            <div className="mx-auto flex min-h-full max-w-[780px] flex-col space-y-5">
              {turns.length === 0 ? (
                <div className="flex min-h-full flex-col items-center pt-6 text-center sm:pt-12">
                  <div
                    style={morph("lina-hello", "lina-part")}
                    className="flex flex-col items-center"
                  >
                    <LinaFace size={64} className="ring-4 ring-teal-soft" />
                    <h2 className="serif mt-4 text-[30px] text-ink leading-tight sm:text-[34px]">
                      {hello()}. O que você quer conferir?
                    </h2>
                    <p className="mt-2 max-w-[52ch] text-[14.5px] text-ink-soft">
                      Respondo só com os documentos oficiais que valiam na data
                      escolhida e mostro a fonte. Se não tiver certeza, chamo a
                      equipe.
                    </p>
                  </div>
                  <div className="mt-6 flex w-full animate-fade flex-col items-center gap-8 text-left">
                    <Sugestoes
                      items={SUGESTOES}
                      onPick={(q) => ask(q)}
                      disabled={busy}
                    />
                    <div className="w-full">
                      <TryExamples onPick={(q) => ask(q)} disabled={busy} />
                    </div>
                  </div>
                </div>
              ) : (
                <>
                  <div style={morph("lina-hello", "lina-part")}>
                    <LinaBubble>
                      Olá! <span aria-hidden="true">👋</span>
                      <br />
                      Como posso te ajudar hoje?
                    </LinaBubble>
                  </div>
                  <ChatThread
                    turns={turns}
                    onCite={setCited}
                    onRetry={(t) => ask(t.question, t.referenceDate)}
                    onReplay={docs.length > 0 ? replay : undefined}
                  />
                </>
              )}
              <div ref={endRef} />
            </div>
          </div>
        </div>

        <div className="px-4 pt-2 pb-4 sm:px-6">
          <div className="mx-auto max-w-[780px]">
            <div style={morph("lina-composer", "lina-part")}>
              <ChatFiles
                files={files}
                onDismiss={dismissFile}
                onEnd={end}
                ending={ending}
              />
              <Composer
                onSend={(q) => ask(q)}
                busy={busy}
                onAttach={attach}
                attachHint={
                  conversationId
                    ? undefined
                    : "Faça uma pergunta primeiro: os arquivos entram depois da primeira resposta"
                }
                autoFocus
              />
            </div>
            <p
              className="mt-2.5 flex items-center justify-center gap-1.5 text-center text-[11.5px] text-ink-soft"
              role={notice ? "status" : undefined}
            >
              <Icon name="info" size={14} className="shrink-0" />
              {notice ?? "Fontes e referências são exibidas nas respostas."}
            </p>
          </div>
        </div>
      </section>
      <SourceDrawer source={cited} onClose={() => setCited(null)} />
      <HistoryDrawer
        open={history}
        current={conversationId}
        onClose={closeHistory}
        onPick={open}
      />
    </div>
  );
}
