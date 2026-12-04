"use client";

import Image from "next/image";
import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { docKind } from "@/lib/documents";
import { dmy } from "@/lib/vigencia";
import { useCorpus } from "../hooks/use-search-stage";
import { morph } from "../lib/morph";
import { isForwarded } from "../lib/team-reply";
import type { AnswerAction, Source, Turn } from "../types";
import { ConsensusNote, disagreed } from "./consensus";
import { ListenButton } from "./listen-button";
import { ProofCard } from "./proof-card";
import { TeamReplyBubble, TeamWaiting } from "./team-reply";

export function LinaAvatar({
  size = 44,
  speaking,
}: {
  size?: number;
  speaking?: boolean;
}) {
  return (
    <span
      className={cn(
        "shrink-0 overflow-hidden rounded-full bg-peach ring-teal ring-offset-2 ring-offset-surface transition-[box-shadow] duration-200 ease-out",
        speaking ? "ring-2" : "ring-0",
      )}
      style={{ width: size, height: size }}
    >
      <Image
        src="/lina/rosto.webp"
        alt=""
        width={size}
        height={size}
        className="size-full object-cover object-top"
      />
    </span>
  );
}

export function UserAvatar() {
  return (
    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 font-medium text-[11.5px] text-ink-soft">
      VC
    </span>
  );
}

export function LinaBubble({
  children,
  avatar = 32,
  className,
}: {
  children: ReactNode;
  avatar?: number;
  className?: string;
}) {
  return (
    <div
      className={cn("text-[15px] text-ink leading-relaxed", className)}
      data-avatar={avatar}
    >
      {children}
    </div>
  );
}

const ESPERA = [
  { from: 0, text: "" },
  { from: 4, text: "Procurando nos documentos vigentes" },
  { from: 12, text: "Está levando um pouco mais que o normal" },
  { from: 25, text: "Ainda conferindo os trechos, já quase lá" },
];

function Typing() {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const start = Date.now();
    const id = window.setInterval(
      () => setSecs(Math.floor((Date.now() - start) / 1000)),
      1000,
    );
    return () => window.clearInterval(id);
  }, []);
  const text = ESPERA.findLast((e) => secs >= e.from)?.text ?? "";
  return (
    <span
      className="flex items-center gap-2.5 py-1"
      role="status"
      aria-label="Procurando nos documentos"
    >
      <span className="flex items-center gap-1">
        {[0, 1, 2].map((i) => (
          <span
            key={i}
            className="size-2 rounded-full bg-ink-faint"
            style={{ animation: `typing 1s ease-in-out ${i * 160}ms infinite` }}
          />
        ))}
      </span>
      {text ? (
        <span key={text} className="animate-rise text-[13px] text-ink-soft">
          {text}
          <span className="ml-2 text-ink-faint tabular-nums">{secs} s</span>
        </span>
      ) : null}
    </span>
  );
}

const DECISAO: Record<AnswerAction, { label: string; dot: string }> = {
  responder: { label: "respondeu com fonte", dot: "bg-success" },
  abster_e_encaminhar: { label: "encaminhou à equipe", dot: "bg-orange" },
  manter_fontes: { label: "recusou o pedido", dot: "bg-danger" },
};

export const sourceKey = (s: Source) => `${s.document}@${s.version}#${s.item}`;

function Message({
  meta,
  children,
}: {
  meta?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-0">
      {meta ? (
        <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-faint">
          {meta}
        </p>
      ) : null}
      <div className="text-[15.5px] text-ink leading-[1.7]">{children}</div>
    </div>
  );
}

function Question({
  children,
  morphName,
  first,
}: {
  children: ReactNode;
  morphName: string;
  first?: boolean;
}) {
  return (
    <div className="flex justify-end">
      <p
        data-first-q={first || undefined}
        style={morph(morphName, "lina-part")}
        className="max-w-[85%] whitespace-pre-line rounded-[20px] rounded-br-[6px] bg-surface-3 px-4 py-2.5 text-[15px] text-ink leading-relaxed"
      >
        {children}
      </p>
    </div>
  );
}

function SourceChip({
  source,
  on,
  onClick,
}: {
  source: Source;
  on?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] transition-[border-color,background-color,color] duration-150",
        on
          ? "border-teal-mist bg-teal-soft text-teal-strong"
          : "border-border bg-surface-2 text-ink-soft hover:border-border-strong hover:text-ink",
      )}
    >
      <Icon name="docs" size={13} />
      {docKind(source.document).label}
      <span className="opacity-70">
        v{source.version} · item {source.item}
      </span>
    </button>
  );
}

function Resposta({
  turn,
  onCite,
  onRetry,
  onReplay,
  split,
  activeKey,
}: {
  turn: Turn;
  split?: boolean;
  activeKey?: string;
  onCite: (s: Source) => void;
  onRetry: (t: Turn) => void;
  onReplay?: (t: Turn) => void;
}) {
  const corpus = useCorpus();

  if (turn.status === "pending") {
    return (
      <Message>
        <Typing />
      </Message>
    );
  }
  if (turn.status === "error" || !turn.answer) {
    return (
      <Message>
        <p>{turn.error ?? "Não consegui responder agora."}</p>
        <button
          type="button"
          onClick={() => onRetry(turn)}
          className="mt-1.5 inline-flex items-center gap-1 text-[13.5px] text-teal hover:underline"
        >
          Tentar de novo <Icon name="refresh" size={13} />
        </button>
      </Message>
    );
  }
  const a = turn.answer;
  const d = DECISAO[a.action];
  const [main, ...rest] = a.sources;
  return (
    <Message
      meta={
        <>
          <span className={cn("size-1.5 rounded-full", d.dot)} />
          {d.label} · regras de {dmy(turn.referenceDate)}
        </>
      }
    >
      {a.rewrittenQuestion ? (
        <p className="mb-1 text-[13px] text-ink-faint">
          Entendi como: {a.rewrittenQuestion}
        </p>
      ) : null}
      <p className="whitespace-pre-line">{a.answer}</p>

      {a.action === "abster_e_encaminhar" ? (
        <p className="mt-2 flex items-start gap-2 text-[13.5px] text-ink-soft">
          <Icon name="users" size={16} className="mt-0.5 shrink-0" />
          <span>
            {a.consensus && disagreed(a.action, a.consensus)
              ? "Os modelos não concordaram, então passei sua pergunta para uma pessoa da equipe."
              : "Passei sua pergunta para uma pessoa da equipe."}{" "}
            A resposta dela vai citar a fonte.{" "}
            <Link
              href="/equipe/fila"
              className="text-teal underline-offset-2 hover:underline"
            >
              Ver a fila
            </Link>
          </span>
        </p>
      ) : null}
      {a.action === "manter_fontes" ? (
        <p className="mt-2 flex items-start gap-2 text-[13.5px] text-ink-soft">
          <Icon name="shield" size={16} className="mt-0.5 shrink-0" />
          Só respondo com os documentos oficiais. Não passo dado pessoal,
          previsão de rendimento nem recomendação de investimento.
        </p>
      ) : null}

      {a.consensus ? <ConsensusNote consensus={a.consensus} /> : null}

      {split && a.sources.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {a.sources.map((s) => (
            <SourceChip
              key={sourceKey(s)}
              source={s}
              on={activeKey === sourceKey(s)}
              onClick={() => onCite(s)}
            />
          ))}
        </div>
      ) : null}

      {!split && main ? (
        <div className="mt-3 space-y-2">
          <ProofCard
            source={main}
            corpus={corpus}
            date={turn.referenceDate}
            onOpen={onCite}
          />
          {rest.length ? (
            <div className="flex flex-wrap gap-1.5">
              {rest.map((s) => (
                <SourceChip
                  key={sourceKey(s)}
                  source={s}
                  onClick={() => onCite(s)}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {a.interactionId || onReplay || main ? (
        <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1">
          {a.interactionId ? (
            <ListenButton interactionId={a.interactionId} />
          ) : null}
          {main ? (
            <Link
              href={`/busca?data=${turn.referenceDate.slice(0, 10)}`}
              onClick={() =>
                sessionStorage.setItem(
                  "lina:trace",
                  a.rewrittenQuestion ?? turn.question,
                )
              }
              className="inline-flex items-center gap-1 text-[13px] text-ink-soft hover:text-ink"
            >
              <Icon name="search" size={13} /> Ver como ela achou isso
            </Link>
          ) : null}
          {onReplay ? (
            <button
              type="button"
              onClick={() => onReplay(turn)}
              className="inline-flex items-center gap-1 text-[13px] text-ink-soft hover:text-ink"
            >
              <Icon name="sparkle" size={13} /> Rever a busca
            </button>
          ) : null}
        </div>
      ) : null}
    </Message>
  );
}

export function ChatThread({
  turns,
  onCite,
  onRetry,
  onReplay,
  compact,
  split,
  activeKey,
  citeFor,
  firstMorph,
}: {
  firstMorph?: string;
  split?: boolean;
  activeKey?: string;
  citeFor?: (turnId: string) => (s: Source) => void;
  turns: Turn[];
  onCite: (s: Source) => void;
  onRetry: (t: Turn) => void;
  onReplay?: (t: Turn) => void;
  compact?: boolean;
}) {
  // Só as trocas novas sobem; as que já existiam (vindas da prévia) chegam pela transição
  const initial = useRef(turns.length);
  return (
    <ol className={cn("space-y-10", compact && "space-y-6")}>
      {turns.map((t, i) => (
        <li
          key={t.id}
          data-turn={t.id}
          className={cn("space-y-6", i >= initial.current && "animate-rise")}
        >
          <Question
            first={i === 0}
            morphName={i === 0 && firstMorph ? firstMorph : `lina-q-${t.id}`}
          >
            {t.question}
          </Question>
          <Resposta
            turn={t}
            onCite={citeFor ? citeFor(t.id) : onCite}
            onRetry={onRetry}
            onReplay={onReplay}
            split={split}
            activeKey={activeKey}
          />
          {t.teamReply?.status === "respondida" ? (
            <TeamReplyBubble reply={t.teamReply} />
          ) : t.status === "done" && isForwarded(t) ? (
            <TeamWaiting />
          ) : null}
        </li>
      ))}
    </ol>
  );
}

export function Sugestoes({
  items,
  onPick,
  disabled,
  icon,
}: {
  items: string[];
  onPick: (q: string) => void;
  disabled?: boolean;
  icon?: boolean;
}) {
  return (
    <ul className="flex flex-wrap gap-2.5">
      {items.map((q) => (
        <li key={q}>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onPick(q)}
            className="inline-flex min-h-10 items-center gap-2.5 rounded-full border border-border-strong bg-surface px-4 py-2 text-left text-[13.5px] text-ink transition-[scale,background-color] duration-150 hover:bg-surface-2 active:scale-[0.98] disabled:opacity-50"
          >
            {icon ? <Icon name="arrowUpRight" size={15} /> : null}
            {q}
          </button>
        </li>
      ))}
    </ul>
  );
}
