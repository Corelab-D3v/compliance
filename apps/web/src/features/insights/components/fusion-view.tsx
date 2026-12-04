"use client";

import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import {
  dropText,
  fusionParams,
  num,
  reasonText,
  topReasons,
} from "../lib/fusion";
import { docLabel } from "../lib/labels";
import type { FusedHit, GraphReason, PlacedNode, Trace } from "../types";

type Pick = (i: number) => void;
type Ref = {
  id: string;
  item?: string | null;
  titulo?: string | null;
  documento?: string | null;
  versao?: string | null;
};

const ORIGIN = {
  vetor: { t: "vetor", c: "bg-pill-blue text-pill-blue-ink" },
  grafo: { t: "grafo", c: "bg-pill-orange text-pill-orange-ink" },
  ambos: { t: "ambos", c: "bg-pill-green text-pill-green-ink" },
} as const;

const reveal = (shown: boolean) =>
  cn(
    "transition-[opacity,translate] duration-400 ease-[var(--ease-out)]",
    shown ? "translate-y-0 opacity-100" : "translate-y-2 opacity-0",
  );

const ordinal = (n: number) => `${n}º`;

/** Vetor e grafo lado a lado, convergindo na lista que vai ao modelo, com os pesos da fusão. */
export function FusionView({
  trace,
  phase,
  nodes,
  byId,
  dropped,
  onPick,
}: {
  trace: Trace;
  phase: number;
  nodes: PlacedNode[];
  byId: Map<string, number>;
  dropped: number[];
  onPick: Pick;
}) {
  const on = trace.mode.graphRag === "on";
  const maxV = Math.max(...trace.vector.map((h) => h.score), 0);
  const maxG = Math.max(...trace.graph.map((h) => h.score), 0);
  const maxF = Math.max(...trace.fused.map((h) => h.rrfScore), 0);
  const ref = { nodes, byId, onPick };

  return (
    <div className="mt-3 space-y-3">
      <div className="grid gap-3 lg:grid-cols-2">
        <Column
          id="col-vetor"
          title="Busca vetorial (Qdrant)"
          hint="Compara o sentido do texto da pergunta com cada trecho"
          swatch="bg-series-1"
          shown={phase >= 2}
        >
          <ol className="-mx-2">
            {trace.vector.slice(0, 6).map((h, i) => (
              <RefRow key={h.id} h={h} n={i + 1} {...ref}>
                <Bar
                  value={h.score / (maxV || 1)}
                  className="bg-series-1"
                  delay={i * 70}
                />
                <span className="mt-1 block text-[12px] text-ink-faint tabular-nums">
                  semelhança {num(h.score)}
                </span>
              </RefRow>
            ))}
          </ol>
        </Column>
        <Column
          id="col-grafo"
          title="Grafo de conhecimento (Apache AGE)"
          hint="Segue as ligações entre os itens e os assuntos da pergunta"
          swatch="bg-series-4"
          shown={phase >= 2}
        >
          {!on ? (
            <p className="text-[13px] text-ink-soft leading-relaxed">
              O GraphRAG está desligado agora: só a busca vetorial conta.
            </p>
          ) : trace.graph.length ? (
            <ol className="-mx-2">
              {trace.graph.slice(0, 6).map((h, i) => (
                <RefRow key={h.id} h={h} n={i + 1} {...ref}>
                  <Bar
                    value={h.score / (maxG || 1)}
                    className="bg-series-4"
                    delay={i * 70}
                  />
                  <Reasons reasons={h.reasons} versao={h.versao} />
                  <span className="mt-0.5 block text-[12px] text-ink-faint tabular-nums">
                    {num(h.score, 1)} pontos
                    {h.damping < 1
                      ? ` · citado por ${h.degree} itens, pontos × ${num(h.damping)}`
                      : ""}
                  </span>
                </RefRow>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-ink-soft leading-relaxed">
              A pergunta não cita assunto, item nem documento que o grafo
              conheça, então ele não sugeriu nada.
            </p>
          )}
        </Column>
      </div>

      <Converge shown={phase >= 3} />

      <section
        aria-labelledby="col-final"
        className={cn(
          "rounded-[14px] border border-ink bg-surface p-4",
          reveal(phase >= 3),
        )}
      >
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h3 id="col-final" className="font-semibold text-[15px] text-ink">
            O que vai para a resposta
          </h3>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-ink-faint">
            <Key className="bg-series-1">parte do vetor</Key>
            <Key className="bg-series-4">parte do grafo</Key>
            <span>= nota final da fusão</span>
          </p>
        </div>
        <ol className="-mx-2 mt-2">
          {trace.fused.map((h, i) => (
            <FusedRow
              key={h.id}
              h={h}
              max={maxF}
              delay={i * 90}
              shown={phase >= 3}
              {...ref}
            />
          ))}
        </ol>
        {dropped.length ? (
          <div className="mt-3 border-border border-t pt-3">
            <p className="text-[12.5px] text-ink-faint">
              Sem o grafo, no lugar entraria:
            </p>
            <ul className="mt-1 space-y-0.5">
              {dropped.map((i) => (
                <li key={nodes[i].id}>
                  <button
                    type="button"
                    onClick={() => onPick(i)}
                    className="rounded-[4px] text-left text-[12.5px] text-ink-soft line-through decoration-ink-faint hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2"
                  >
                    {nodes[i].label} · {docLabel(nodes[i].doc ?? "", "")}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <p className="mt-3 border-border border-t pt-3 text-[12.5px] text-ink-faint leading-relaxed">
          A resposta só pode citar estes trechos, como [S1] e [S2]. A nota é a
          soma das duas partes: quem aparece nas duas listas soma as duas.
        </p>
      </section>

      <div
        className={cn(
          "grid gap-3 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]",
          reveal(phase >= 3),
        )}
      >
        <LeftOut trace={trace} {...ref} />
        <Params trace={trace} />
      </div>
    </div>
  );
}

function Column({
  id,
  title,
  hint,
  swatch,
  shown,
  children,
}: {
  id: string;
  title: string;
  hint: string;
  swatch: string;
  shown: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "min-w-0 rounded-[14px] border border-border bg-surface p-4",
        reveal(shown),
      )}
    >
      <h3
        id={id}
        className="flex items-center gap-2 font-semibold text-[15px] text-ink"
      >
        <span
          aria-hidden="true"
          className={cn("size-2.5 shrink-0 rounded-full", swatch)}
        />
        {title}
      </h3>
      <p className="mt-0.5 text-[12.5px] text-ink-faint">{hint}</p>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** Duas linhas que saem das colunas e se encontram na lista final. */
function Converge({ shown }: { shown: boolean }) {
  return (
    <div
      aria-hidden="true"
      // As duas linhas se desenham de cima para baixo, das colunas até a lista final
      className={cn(
        "relative h-9 transition-[clip-path] duration-300 ease-[var(--ease-out)]",
        shown ? "[clip-path:inset(0)]" : "[clip-path:inset(0_0_100%_0)]",
      )}
    >
      <svg
        aria-hidden="true"
        className="absolute inset-0 size-full max-lg:hidden"
        viewBox="0 0 100 36"
        preserveAspectRatio="none"
      >
        <path
          d="M25 0 C25 20, 50 14, 50 36"
          className="fill-none stroke-series-1"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
        <path
          d="M75 0 C75 20, 50 14, 50 36"
          className="fill-none stroke-series-4"
          strokeWidth="1.5"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <span className="absolute inset-x-0 top-1/2 flex -translate-y-1/2 justify-center lg:hidden">
        <span className="h-9 w-px bg-border-strong" />
      </span>
    </div>
  );
}

function Bar({
  value,
  className,
  delay,
}: {
  value: number;
  className: string;
  delay: number;
}) {
  return (
    <span
      aria-hidden="true"
      className="mt-1.5 block h-1 overflow-hidden rounded-full bg-surface-3"
    >
      <span
        className={cn(
          "block h-full origin-left animate-[grow-x_300ms_var(--ease-out)_both] rounded-full",
          className,
        )}
        style={{
          width: `${Math.max(4, value * 100)}%`,
          animationDelay: `${delay + 120}ms`,
        }}
      />
    </span>
  );
}

function Key({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        aria-hidden="true"
        className={cn("h-2 w-3 rounded-full", className)}
      />
      {children}
    </span>
  );
}

function Reasons({
  reasons,
  versao,
}: {
  reasons: GraphReason[];
  versao?: string | null;
}) {
  if (!reasons.length) return null;
  const top = topReasons(reasons);
  const text = (r: GraphReason) => reasonText(r, versao);
  const rest = top.length - 2;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1">
      {top.slice(0, 2).map((r) => (
        <span
          key={`${r.tipo}:${r.de}`}
          className="rounded-full bg-surface-2 px-2 py-0.5 text-[12px] text-ink-soft"
        >
          {text(r)}
        </span>
      ))}
      {rest > 0 ? (
        <span
          className="px-1 py-0.5 text-[12px] text-ink-faint"
          title={top.slice(2).map(text).join(" · ")}
        >
          <span aria-hidden="true">
            +{rest} {rest === 1 ? "motivo" : "motivos"}
          </span>
          <span className="sr-only">
            Outros motivos: {top.slice(2).map(text).join("; ")}
          </span>
        </span>
      ) : null}
    </span>
  );
}

function where(h: Ref, nodes: PlacedNode[], byId: Map<string, number>) {
  const i = byId.get(h.id);
  const n = i != null ? nodes[i] : null;
  const title = h.titulo
    ? `${h.item ?? ""} ${h.titulo}`.trim()
    : (n?.title ?? h.id);
  const doc = n?.doc ? docLabel(n.doc, "") : (h.documento ?? "");
  const version = h.versao ?? n?.version;
  return {
    i,
    title,
    doc: [doc, version ? `v${version}` : ""].filter(Boolean).join(" "),
  };
}

function RefRow({
  h,
  n,
  nodes,
  byId,
  onPick,
  children,
}: {
  h: Ref;
  n: number;
  nodes: PlacedNode[];
  byId: Map<string, number>;
  onPick: Pick;
  children: ReactNode;
}) {
  const w = where(h, nodes, byId);
  return (
    <li className="animate-[fade-in_300ms_var(--ease-out)_both]">
      <button
        type="button"
        disabled={w.i == null}
        onClick={() => w.i != null && onPick(w.i)}
        className="flex w-full items-start gap-2.5 rounded-[8px] px-2 py-2 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-teal disabled:hover:bg-transparent"
      >
        <span className="mt-px w-5 shrink-0 text-right text-[12px] text-ink-faint tabular-nums">
          {ordinal(n)}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[13px] text-ink leading-snug">
            {w.title}
          </span>
          {w.doc ? (
            <span className="mt-0.5 block truncate text-[12px] text-ink-faint">
              {w.doc}
            </span>
          ) : null}
          {children}
        </span>
      </button>
    </li>
  );
}

function FusedRow({
  h,
  max,
  delay,
  shown,
  nodes,
  byId,
  onPick,
}: {
  h: FusedHit;
  max: number;
  delay: number;
  shown: boolean;
  nodes: PlacedNode[];
  byId: Map<string, number>;
  onPick: Pick;
}) {
  const w = where(h, nodes, byId);
  const o = ORIGIN[h.origin];
  const v = h.vector?.rrf ?? 0;
  const g = h.graph?.rrf ?? 0;
  const parts = [
    h.vector
      ? `vetor ${ordinal(h.vector.rank)} lugar ${num(v, 4)}`
      : "vetor não trouxe",
    h.graph
      ? `grafo ${ordinal(h.graph.rank)} lugar ${num(g, 4)}`
      : "grafo não trouxe",
  ];
  return (
    <li>
      <button
        type="button"
        disabled={w.i == null}
        onClick={() => w.i != null && onPick(w.i)}
        className="flex w-full items-start gap-3 rounded-[8px] px-2 py-2.5 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-teal disabled:hover:bg-transparent"
      >
        <span className="mt-px grid h-5 min-w-7 shrink-0 place-items-center rounded-[6px] bg-inverse font-semibold text-[11px] text-on-inverse tabular-nums">
          S{h.rank}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
            <span className="min-w-0 text-[13.5px] text-ink leading-snug">
              {w.title}
              <span className="mt-0.5 block text-[12px] text-ink-faint">
                {w.doc}
              </span>
            </span>
            <span className="flex shrink-0 items-center gap-1.5">
              {h.insertedByGraph ? (
                <span className="text-[12px] text-ink-faint">
                  vaga do grafo
                </span>
              ) : null}
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 font-medium text-[12px]",
                  o.c,
                )}
              >
                {o.t}
              </span>
            </span>
          </span>
          <span className="mt-2 flex items-center gap-3">
            <span
              aria-hidden="true"
              className="flex h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-3"
            >
              {/* Vetor e grafo crescem juntos a partir de 0: recorte da esquerda para a direita */}
              <span
                className={cn(
                  "flex h-full w-full transition-[clip-path] duration-300 ease-[var(--ease-out)]",
                  shown
                    ? "[clip-path:inset(0)]"
                    : "[clip-path:inset(0_100%_0_0)]",
                )}
                style={{ transitionDelay: `${delay}ms` }}
              >
                <span
                  className={cn(
                    "h-full bg-series-1",
                    g ? "rounded-l-full" : "rounded-full",
                  )}
                  style={{ width: `${(v / (max || 1)) * 100}%` }}
                />
                <span
                  className={cn(
                    "h-full bg-series-4",
                    v ? "ml-px rounded-r-full" : "rounded-full",
                  )}
                  style={{ width: `${(g / (max || 1)) * 100}%` }}
                />
              </span>
            </span>
            <span className="shrink-0 font-medium text-[13px] text-ink tabular-nums">
              {num(h.rrfScore, 4)}
            </span>
          </span>
          <span className="mt-1 block text-[12px] text-ink-faint tabular-nums">
            {parts.join(" + ")}
          </span>
          {h.graph ? (
            <Reasons reasons={h.graph.reasons} versao={h.versao} />
          ) : null}
        </span>
      </button>
    </li>
  );
}

// Os motivos raros primeiro e abertos; vigência e mínimo costumam ser longos e ficam recolhidos
const DROP_ORDER = [
  "limite_de_insercoes",
  "fusao",
  "sem_trecho",
  "top_k",
  "vigencia",
  "minimo",
] as const;
const DROP_OPEN = new Set<string>([
  "limite_de_insercoes",
  "fusao",
  "sem_trecho",
]);

function LeftOut({
  trace,
  nodes,
  byId,
  onPick,
}: {
  trace: Trace;
  nodes: PlacedNode[];
  byId: Map<string, number>;
  onPick: Pick;
}) {
  const on = trace.mode.graphRag === "on";
  const groups = DROP_ORDER.map((reason) => ({
    reason,
    list: trace.graphDropped.filter((h) => h.reason === reason),
  })).filter((g) => g.list.length);
  return (
    <section
      aria-labelledby="fora-t"
      className="min-w-0 rounded-[14px] border border-border bg-surface p-4"
    >
      <h3 id="fora-t" className="font-semibold text-[15px] text-ink">
        O que o grafo sugeriu e ficou de fora
      </h3>
      {!on ? (
        <p className="mt-2 text-[13px] text-ink-soft leading-relaxed">
          Com o GraphRAG desligado, o grafo não sugere nada.
        </p>
      ) : !groups.length ? (
        <p className="mt-2 text-[13px] text-ink-soft leading-relaxed">
          Tudo o que o grafo sugeriu para esta pergunta entrou na lista final.
        </p>
      ) : (
        <div className="mt-2 divide-y divide-border">
          {groups.map((g) => (
            <details
              key={g.reason}
              open={DROP_OPEN.has(g.reason)}
              className="group py-1"
            >
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-[8px] py-2 text-[13px] text-ink focus-visible:outline-2 focus-visible:outline-teal [&::-webkit-details-marker]:hidden">
                <Icon
                  name="chevronDown"
                  size={14}
                  className="-rotate-90 shrink-0 text-ink-faint transition-transform duration-200 ease-[var(--ease-out)] group-open:rotate-0"
                />
                <span className="min-w-0 flex-1 first-letter:uppercase">
                  {dropText(g.reason, trace.fusion.maxInserts)}
                </span>
                <span className="shrink-0 rounded-full bg-pill-gray px-2 py-0.5 font-medium text-[12px] text-pill-gray-ink tabular-nums">
                  {g.list.length}
                </span>
              </summary>
              <ul className="-mx-2 pb-1">
                {g.list.map((h) => {
                  const w = where(h, nodes, byId);
                  const why = topReasons(h.reasons)[0];
                  return (
                    <li key={h.id}>
                      <button
                        type="button"
                        disabled={w.i == null}
                        onClick={() => w.i != null && onPick(w.i)}
                        className="flex w-full flex-col gap-0.5 rounded-[8px] px-2 py-1.5 pl-8 text-left transition-colors hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-teal disabled:hover:bg-transparent"
                      >
                        <span className="text-[13px] text-ink leading-snug">
                          {w.title}
                          {w.doc ? (
                            <span className="text-ink-faint"> · {w.doc}</span>
                          ) : null}
                        </span>
                        {why ? (
                          <span className="text-[12px] text-ink-faint">
                            sugerido porque {reasonText(why, h.versao)}
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          ))}
        </div>
      )}
    </section>
  );
}

// Rodada de calibração no conjunto de desenvolvimento (busca: trecho certo entre os recuperados)
const CALIBRATION = { total: 30, vector: 27, graph: 29 };

function Params({ trace }: { trace: Trace }) {
  const c = CALIBRATION;
  return (
    <section
      aria-labelledby="params-t"
      className="min-w-0 rounded-[14px] border border-border bg-surface p-4"
    >
      <h3 id="params-t" className="font-semibold text-[15px] text-ink">
        Como a fusão está regulada
      </h3>
      <dl className="mt-3 divide-y divide-border">
        {fusionParams(trace).map((p) => (
          <div
            key={p.k}
            className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 py-2"
          >
            <dt className="text-[13px] text-ink-soft">{p.k}</dt>
            <dd className="text-right font-medium text-[13px] text-ink tabular-nums">
              {p.v}
            </dd>
            <dd className="col-span-2 mt-0.5 text-[12px] text-ink-faint leading-relaxed">
              {p.d}
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-3 rounded-[10px] bg-callout p-3">
        <p className="text-[12.5px] text-ink-soft leading-relaxed">
          Na calibração, a busca achou o trecho certo em{" "}
          <strong className="font-semibold text-ink tabular-nums">
            {c.vector} de {c.total}
          </strong>{" "}
          perguntas do conjunto de desenvolvimento só com o vetor, e em{" "}
          <strong className="font-semibold text-ink tabular-nums">
            {c.graph} de {c.total}
          </strong>{" "}
          com o grafo.
        </p>
        <div aria-hidden="true" className="mt-2.5 space-y-1.5">
          {[
            { t: "Só vetor", v: c.vector, cls: "bg-series-1" },
            { t: "Com o grafo", v: c.graph, cls: "bg-series-4" },
          ].map((r) => (
            <div
              key={r.t}
              className="grid grid-cols-[84px_minmax(0,1fr)_40px] items-center gap-2 text-[12px] text-ink-faint tabular-nums"
            >
              <span>{r.t}</span>
              <span className="h-1.5 overflow-hidden rounded-full bg-surface-3">
                <span
                  className={cn("block h-full rounded-full", r.cls)}
                  style={{ width: `${(r.v / c.total) * 100}%` }}
                />
              </span>
              <span className="text-right">
                {r.v}/{c.total}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
