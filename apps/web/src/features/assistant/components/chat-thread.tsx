"use client";

import Link from "next/link";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { DecisionChip } from "@/components/ui/decision-chip";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { docKind, todayInSaoPaulo } from "@/lib/documents";
import { dmy } from "@/lib/vigencia";
import { useCorpus } from "../hooks/use-search-stage";
import { morph } from "../lib/morph";
import { messageAnchor, quoteOf } from "../lib/reply";
import { isForwarded } from "../lib/team-reply";
import type { ReplyTo, Source, Turn } from "../types";
import { ConsensusVotes, disagreed } from "./consensus";
import { iconAction, ListenButton } from "./listen-button";
import { ProofCard } from "./proof-card";
import { SentQuote } from "./reply-quote";
import { TeamReplyBubble, TeamWaiting } from "./team-reply";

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

export const sourceKey = (s: Source) => `${s.document}@${s.version}#${s.item}`;

// Alvo da citação: recebe foco (sem entrar no Tab) e o destaque breve do salto
const anchorClass =
  "outline-none focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-4";

/** Rola até o balão citado, põe o foco nele (leitor de tela anuncia) e o destaca por um instante. */
function jumpTo(replyTo: ReplyTo) {
  const el = document.querySelector<HTMLElement>(
    `[data-msg="${messageAnchor(replyTo)}"]`,
  );
  if (!el) return;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ block: "center", behavior: still ? "auto" : "smooth" });
  el.focus({ preventScroll: true });
  el.animate(
    [
      { boxShadow: "0 0 0 6px var(--teal-mist)" },
      { boxShadow: "0 0 0 6px transparent" },
    ],
    { duration: still ? 600 : 1600, easing: "cubic-bezier(0.23, 1, 0.32, 1)" },
  );
}

// Ações discretas: no hover/foco do balão (no toque, sempre à vista)
const revealOnQuestion =
  "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/q:opacity-100 [@media(hover:hover)]:group-hover/q:opacity-100";

function ReplyButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title="Responder"
      className={iconAction}
    >
      <Icon name="reply" size={15} />
      <span className="sr-only">{label}</span>
    </button>
  );
}

function Message({
  meta,
  anchor,
  children,
}: {
  meta?: ReactNode;
  anchor?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn("min-w-0", anchor && cn("rounded-[10px]", anchorClass))}
      data-msg={anchor}
      tabIndex={anchor ? -1 : undefined}
    >
      {meta ? <div className="mb-2">{meta}</div> : null}
      <div className="text-[15.5px] text-ink leading-[1.7]">{children}</div>
    </div>
  );
}

function Question({
  children,
  morphName,
  first,
  anchor,
  quote,
  onReply,
}: {
  children: ReactNode;
  morphName: string;
  first?: boolean;
  anchor?: string;
  /** Citação da mensagem que esta pergunta respondeu. */
  quote?: ReactNode;
  onReply?: () => void;
}) {
  return (
    <div className="group/q flex items-center justify-end gap-1">
      {onReply ? (
        <span
          className={cn(
            "transition-opacity duration-150 ease-out",
            revealOnQuestion,
          )}
        >
          <ReplyButton label="Responder à sua pergunta" onClick={onReply} />
        </span>
      ) : null}
      <div
        data-first-q={first || undefined}
        data-msg={anchor}
        tabIndex={anchor ? -1 : undefined}
        style={morph(morphName, "lina-part")}
        className={cn(
          "min-w-0 max-w-[85%] rounded-[20px] rounded-br-[6px] bg-surface-3 text-[15px] text-ink leading-relaxed",
          // Com citação, ela encosta na borda (8 px) e o texto alinha com o dela
          quote ? "p-2" : "px-4 py-2.5",
          anchorClass,
        )}
      >
        {quote}
        <p
          className={cn("whitespace-pre-line", quote ? "px-2.5 pb-0.5" : null)}
        >
          {children}
        </p>
      </div>
    </div>
  );
}

function SourceChip({
  source,
  on,
  fresh,
  onClick,
}: {
  source: Source;
  on?: boolean;
  fresh?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={cn(
        "inline-flex h-7 items-center gap-1.5 rounded-full border px-2.5 text-[12.5px] pointer-coarse:h-11 transition-[border-color,background-color,color] duration-150",
        fresh && "cite-pulse",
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
  onReply,
  split,
  activeKey,
  last,
  fresh,
}: {
  onReply?: (r: ReplyTo) => void;
  turn: Turn;
  last?: boolean;
  /** A resposta acabou de chegar (não veio do histórico): selo e fontes animam uma vez. */
  fresh?: boolean;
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
          className="mt-1.5 inline-flex items-center gap-1 text-[13.5px] text-teal hover:underline pointer-coarse:min-h-11"
        >
          Tentar de novo <Icon name="refresh" size={13} />
        </button>
      </Message>
    );
  }
  const a = turn.answer;
  const [main, ...rest] = a.sources;
  const ref = turn.referenceDate.slice(0, 10);
  const why =
    a.action === "abster_e_encaminhar" ? (
      <p>
        {a.consensus && disagreed(a.action, a.consensus)
          ? "Os modelos não concordaram, então passei a pergunta para uma pessoa da equipe."
          : "Nenhum trecho em vigor responde com segurança, então passei a pergunta para uma pessoa da equipe."}{" "}
        A resposta dela aparece aqui e cita a fonte.{" "}
        <Link
          href="/equipe/fila"
          className="text-teal underline-offset-2 hover:underline"
        >
          Ver a fila
        </Link>
      </p>
    ) : a.action === "manter_fontes" ? (
      <p>
        Só respondo com os documentos oficiais. Não passo dado pessoal, previsão
        de rendimento nem recomendação de investimento.
      </p>
    ) : null;
  const meta = (
    <>
      <DecisionChip action={a.action} animate={fresh} />
      {/* Uma frase só no caso "hoje", para a tradução (EN) pegar a expressão inteira */}
      <span>
        {ref === todayInSaoPaulo() ? (
          "regras de hoje"
        ) : (
          <>regras de {dmy(ref)}</>
        )}
      </span>
    </>
  );
  const { interactionId } = a;
  return (
    <Message
      anchor={
        interactionId
          ? messageAnchor({ interactionId, kind: "lina" })
          : undefined
      }
      meta={
        // Conversa social: nenhuma regra foi usada, então sem selo de decisão nem data das regras
        a.action === "conversar" ? undefined : why || a.consensus ? (
          <details className="group/why text-[12.5px] text-ink-faint">
            <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-full pointer-coarse:min-h-11 focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
              {meta}
              <Icon
                name="chevronDown"
                size={14}
                className="transition-transform duration-200 ease-out group-open/why:rotate-180"
              />
              <span className="sr-only">Por quê</span>
            </summary>
            <div className="mt-2 max-w-[60ch] space-y-2.5 border-border border-l-2 pl-3 text-[13px] text-ink-soft leading-relaxed">
              {why}
              {a.consensus ? <ConsensusVotes consensus={a.consensus} /> : null}
            </div>
          </details>
        ) : (
          <span className="flex items-center gap-1.5 text-[12.5px] text-ink-faint">
            {meta}
          </span>
        )
      }
    >
      {a.rewrittenQuestion ? (
        <p className="mb-1 text-[13px] text-ink-faint">
          Entendi como: {a.rewrittenQuestion}
        </p>
      ) : null}
      <p className="whitespace-pre-line">{a.answer}</p>

      {split && a.sources.length ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {a.sources.map((s) => (
            <SourceChip
              key={sourceKey(s)}
              source={s}
              on={activeKey === sourceKey(s)}
              fresh={fresh}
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
            className={fresh ? "cite-pulse" : undefined}
          />
          {rest.length ? (
            <div className="flex flex-wrap gap-1.5">
              {rest.map((s) => (
                <SourceChip
                  key={sourceKey(s)}
                  source={s}
                  fresh={fresh}
                  onClick={() => onCite(s)}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {interactionId || onReplay || main ? (
        // Ações secundárias: na última resposta sempre à vista; nas anteriores, no hover/foco (no toque, sempre)
        <div
          className={cn(
            "-ml-1.5 mt-2 flex items-center gap-0.5 transition-opacity duration-150 ease-out",
            !last &&
              "[@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/turn:opacity-100 [@media(hover:hover)]:group-hover/turn:opacity-100 [@media(hover:hover)]:has-[[data-active]]:opacity-100",
          )}
        >
          {interactionId && onReply ? (
            <ReplyButton
              label="Responder à Lina"
              onClick={() => onReply({ interactionId, kind: "lina" })}
            />
          ) : null}
          {interactionId ? (
            <ListenButton interactionId={interactionId} />
          ) : null}
          {main ? (
            <Link
              href={`/busca?data=${ref}`}
              onClick={() =>
                sessionStorage.setItem(
                  "lina:trace",
                  a.rewrittenQuestion ?? turn.question,
                )
              }
              title="Ver como ela achou isso"
              className={iconAction}
            >
              <Icon name="search" size={15} />
              <span className="sr-only">Ver como ela achou isso</span>
            </Link>
          ) : null}
          {onReplay ? (
            <button
              type="button"
              onClick={() => onReplay(turn)}
              title="Rever a busca"
              className={iconAction}
            >
              <Icon name="sparkle" size={15} />
              <span className="sr-only">Rever a busca</span>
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
  onReply,
  compact,
  split,
  activeKey,
  citeFor,
  firstMorph,
}: {
  /** Liga a ação "Responder" em cada balão: a pergunta seguinte cita a mensagem escolhida. */
  onReply?: (r: ReplyTo) => void;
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
  // Visto pendente/aguardando nesta tela = chegou ao vivo. Conversa reaberta chega pronta e não anima.
  const seenPending = useRef(new Set<string>());
  const seenWaiting = useRef(new Set<string>());
  return (
    <ol className={cn("space-y-10", compact && "space-y-6")}>
      {turns.map((t, i) => {
        const interactionId = t.answer?.interactionId;
        const { replyTo, teamReply } = t;
        if (t.status === "pending") seenPending.current.add(t.id);
        const waiting = t.status === "done" && isForwarded(t);
        if (waiting && teamReply?.status !== "respondida")
          seenWaiting.current.add(t.id);
        return (
          <li
            key={t.id}
            data-turn={t.id}
            className={cn(
              "group/turn space-y-6",
              i >= initial.current && "animate-rise",
            )}
          >
            <Question
              first={i === 0}
              morphName={i === 0 && firstMorph ? firstMorph : `lina-q-${t.id}`}
              anchor={
                interactionId
                  ? messageAnchor({ interactionId, kind: "pergunta" })
                  : undefined
              }
              onReply={
                interactionId && onReply
                  ? () => onReply({ interactionId, kind: "pergunta" })
                  : undefined
              }
              quote={
                replyTo ? (
                  <SentQuote
                    quote={quoteOf(turns, replyTo)}
                    onJump={() => jumpTo(replyTo)}
                  />
                ) : null
              }
            >
              {t.question}
            </Question>
            <Resposta
              onReply={onReply}
              turn={t}
              onCite={citeFor ? citeFor(t.id) : onCite}
              onRetry={onRetry}
              onReplay={onReplay}
              split={split}
              activeKey={activeKey}
              last={i === turns.length - 1}
              fresh={seenPending.current.has(t.id)}
            />
            {teamReply?.status === "respondida" ? (
              <TeamReplyBubble
                reply={teamReply}
                live={seenWaiting.current.has(t.id)}
                onReply={
                  onReply
                    ? () =>
                        onReply({
                          interactionId: teamReply.interactionId,
                          kind: "equipe",
                        })
                    : undefined
                }
              />
            ) : waiting ? (
              <TeamWaiting />
            ) : null}
          </li>
        );
      })}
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
