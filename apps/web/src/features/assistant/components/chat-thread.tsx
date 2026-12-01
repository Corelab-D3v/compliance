"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Pill, type PillTone } from "@/components/ui/pill";
import { cn } from "@/lib/cn";
import { docKind } from "@/lib/documents";
import { dmy } from "@/lib/vigencia";
import { morph } from "../lib/morph";
import type { AnswerAction, Source, Turn } from "../types";
import { ListenButton } from "./listen-button";

const ACAO: Record<AnswerAction, { tone: PillTone; label: string }> = {
  responder: { tone: "green", label: "Com fonte" },
  abster_e_encaminhar: { tone: "orange", label: "Encaminhada à equipe" },
  manter_fontes: { tone: "purple", label: "Instrução recusada" },
};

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
    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-strong font-medium text-[12px] text-on-accent">
      VC
    </span>
  );
}

export function LinaBubble({
  children,
  avatar = 44,
  className,
}: {
  children: React.ReactNode;
  avatar?: number;
  className?: string;
}) {
  return (
    <div className={cn("flex items-start gap-3", className)}>
      <LinaAvatar size={avatar} />
      <div className="min-w-0 max-w-[620px] rounded-[16px] rounded-tl-[6px] bg-surface-2 px-4 py-3 text-[14.5px] text-ink leading-relaxed">
        {children}
      </div>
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
      aria-label="A Lina está procurando nos documentos"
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

function Sources({
  id,
  sources,
  onCite,
}: {
  id: string;
  sources: Source[];
  onCite: (s: Source) => void;
}) {
  return (
    <div className="mt-3 rounded-[14px] border border-border bg-surface px-4 py-3">
      {sources[0]?.excerpt ? (
        <button
          type="button"
          onClick={() => onCite(sources[0])}
          data-evidence={id}
          className="mb-3 block w-full rounded-[10px] border-orange border-l-[3px] bg-surface-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-3"
        >
          <span className="block text-[11.5px] text-ink-soft">
            Trecho citado · {docKind(sources[0].document).label} v
            {sources[0].version} · §{sources[0].item}
          </span>
          <span className="mt-1 block text-[13.5px] text-ink leading-relaxed">
            <span className="evidence-mark">“{sources[0].excerpt.trim()}”</span>
          </span>
        </button>
      ) : null}
      <p className="font-medium text-[12.5px] text-ink">Fontes consultadas</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {sources.map((s) => (
          <li key={`${s.document}${s.item}`}>
            <button
              type="button"
              onClick={() => onCite(s)}
              className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-border bg-surface-2 px-2.5 text-[12px] text-ink transition-colors hover:border-border-strong"
            >
              <Icon name="docs" size={14} className="text-file-md" />
              {docKind(s.document).label} v{s.version} · §{s.item}
              <Icon name="external" size={13} className="text-ink-soft" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Resposta({
  turn,
  onCite,
  onRetry,
  onReplay,
}: {
  turn: Turn;
  onCite: (s: Source) => void;
  onRetry: (t: Turn) => void;
  onReplay?: (t: Turn) => void;
}) {
  const [open, setOpen] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  if (turn.status === "pending") {
    return (
      <LinaBubble>
        <Typing />
      </LinaBubble>
    );
  }
  if (turn.status === "error" || !turn.answer) {
    return (
      <LinaBubble>
        <p>{turn.error ?? "Não consegui responder agora."}</p>
        <button
          type="button"
          onClick={() => onRetry(turn)}
          className="mt-1.5 inline-flex items-center gap-1 text-[13px] text-teal hover:underline"
        >
          Tentar de novo <Icon name="refresh" size={13} />
        </button>
      </LinaBubble>
    );
  }
  const a = turn.answer;
  const acao = ACAO[a.action];
  return (
    <div className="flex items-start gap-3">
      <LinaAvatar speaking={speaking} />
      <div className="min-w-0 max-w-[640px] flex-1">
        <div className="rounded-[16px] rounded-tl-[6px] bg-surface-2 px-4 py-3 text-[14.5px] text-ink leading-relaxed">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <Pill tone={acao.tone}>{acao.label}</Pill>
            <span className="text-[12px] text-ink-soft">
              regras de {dmy(turn.referenceDate)}
            </span>
          </div>
          {a.rewrittenQuestion ? (
            <p className="mb-1.5 text-[12.5px] text-ink-soft">
              Entendi como: {a.rewrittenQuestion}
            </p>
          ) : null}
          <p className="whitespace-pre-line">{a.answer}</p>
          {a.action === "abster_e_encaminhar" ? (
            <p className="mt-2 text-[13px] text-ink-soft">
              Sua dúvida foi para a{" "}
              <Link
                href="/equipe/fila"
                className="text-teal underline-offset-2 hover:underline"
              >
                fila da equipe
              </Link>
              .
            </p>
          ) : null}
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1">
            {a.sources.length > 0 ? (
              <button
                type="button"
                onClick={() => setOpen((v) => !v)}
                aria-expanded={open}
                className="inline-flex items-center gap-1 text-[13px] text-teal hover:underline"
              >
                {open ? "Ocultar fontes" : `Ver fontes (${a.sources.length})`}
                <Icon
                  name="arrowRight"
                  size={13}
                  className={cn(
                    "transition-transform duration-200",
                    open && "rotate-90",
                  )}
                />
              </button>
            ) : null}
            {a.interactionId ? (
              <ListenButton
                interactionId={a.interactionId}
                onSpeaking={setSpeaking}
              />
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
        </div>
        {open && a.sources.length > 0 ? (
          <Sources id={turn.id} sources={a.sources} onCite={onCite} />
        ) : null}
      </div>
    </div>
  );
}

/** As trocas da conversa: pergunta à direita, resposta da Lina à esquerda com as fontes. */
export function ChatThread({
  turns,
  onCite,
  onRetry,
  onReplay,
  compact,
}: {
  turns: Turn[];
  onCite: (s: Source) => void;
  onRetry: (t: Turn) => void;
  onReplay?: (t: Turn) => void;
  compact?: boolean;
}) {
  // Só as trocas novas sobem; as que já existiam (vindas da prévia) chegam pela transição
  const initial = useRef(turns.length);
  return (
    <ol className={cn("space-y-5", compact && "space-y-4")}>
      {turns.map((t, i) => (
        <li
          key={t.id}
          className={cn("space-y-4", i >= initial.current && "animate-rise")}
        >
          <div className="flex items-start justify-end gap-3">
            <p
              className="max-w-[520px] rounded-[16px] rounded-tr-[6px] bg-teal-strong px-4 py-2.5 text-[14px] text-on-accent"
              style={morph(`lina-q-${t.id}`, "lina-part")}
            >
              {t.question}
            </p>
            {compact ? null : <UserAvatar />}
          </div>
          <Resposta
            turn={t}
            onCite={onCite}
            onRetry={onRetry}
            onReplay={onReplay}
          />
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
            className="inline-flex min-h-10 items-center gap-2.5 rounded-full border border-border-strong bg-surface px-4 py-2 text-left text-[13.5px] text-ink transition-[transform,background-color] duration-150 hover:bg-surface-2 active:scale-[0.98] disabled:opacity-50"
          >
            {icon ? <Icon name="arrowUpRight" size={15} /> : null}
            {q}
          </button>
        </li>
      ))}
    </ul>
  );
}
