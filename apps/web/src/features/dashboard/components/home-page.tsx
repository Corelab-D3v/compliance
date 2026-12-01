import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { LineChart } from "@/components/ui/line-chart";
import { Pill, type PillTone } from "@/components/ui/pill";
import type { LinaSuggestion } from "@/features/assistant/components/chat-panel";
import type { AnswerAction } from "@/features/assistant/types";
import { REASON_LABEL } from "@/features/handoffs/types";
import { RULES } from "@/features/security/types";
import { cn } from "@/lib/cn";
import { docKind, protocolOf, todayInSaoPaulo } from "@/lib/documents";
import { ago, norm, pct, shortDay, timeBR } from "@/lib/format";
import { dmy, vigenciaOf } from "@/lib/vigencia";
import { loadDashboard } from "../services/dashboard.service";
import { HomeLayout } from "./home-layout";

const ACAO: Record<AnswerAction, { tone: PillTone; label: string }> = {
  responder: { tone: "green", label: "Com fonte" },
  abster_e_encaminhar: { tone: "orange", label: "Encaminhada" },
  manter_fontes: { tone: "purple", label: "Instrução recusada" },
};

const num = (n: number, digits = 0) =>
  n.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

function greeting() {
  const h = Number(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      hour: "numeric",
      hourCycle: "h23",
    }).format(new Date()),
  );
  return h < 12 ? "Bom dia" : h < 18 ? "Boa tarde" : "Boa noite";
}

type Segment = { value: number; className: string; label: string };

function Segments({ parts }: { parts: Segment[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  return (
    <div>
      <div className="flex h-1.5 gap-[3px]" aria-hidden="true">
        {total === 0 ? (
          <span className="flex-1 rounded-full bg-surface-3" />
        ) : (
          parts
            .filter((p) => p.value > 0)
            .map((p) => (
              <span
                key={p.label}
                className={cn("rounded-full", p.className)}
                style={{ flexGrow: p.value }}
              />
            ))
        )}
      </div>
      <ul className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11.5px] text-ink-soft">
        {parts.map((p) => (
          <li key={p.label} className="flex items-center gap-1.5">
            <span className={cn("size-1.5 rounded-full", p.className)} />
            <span className="tabular-nums">{num(p.value)}</span> {p.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Kpi({
  dot,
  label,
  href,
  value,
  unit,
  children,
}: {
  dot: string;
  label: string;
  href: string;
  value: string;
  unit: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-surface-2/60"
    >
      <span className="flex items-center gap-2 text-[12.5px] text-ink-soft">
        <span className={cn("size-1.5 rounded-full", dot)} />
        {label}
        <Icon
          name="arrowUpRight"
          size={14}
          className="ml-auto text-ink-faint transition-colors group-hover:text-ink"
        />
      </span>
      <span className="flex min-w-0 items-baseline gap-2">
        <span className="font-semibold text-[30px] text-ink tabular-nums leading-none tracking-[-0.02em]">
          {value}
        </span>
        <span className="truncate text-[12.5px] text-ink-soft">{unit}</span>
      </span>
      <div className="mt-auto">{children}</div>
    </Link>
  );
}

function Card({
  title,
  action,
  children,
  className,
}: {
  title: string;
  action?: { href: string; label: string };
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("card flex flex-col p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-[15px] text-ink">{title}</h2>
        {action ? (
          <Link
            href={action.href}
            className="inline-flex items-center gap-1 text-[12.5px] text-ink-soft transition-colors hover:text-ink"
          >
            {action.label} <Icon name="arrowRight" size={14} />
          </Link>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export async function HomePage() {
  const d = await loadDashboard();
  const now = Date.now();
  const today = todayInSaoPaulo();

  const runs = d.history.map((e, i, all) => {
    const total = e.summary.sets.find((s) => s.name === "total");
    const cat = (name: string) => {
      const c = e.summary.categories.find((x) => norm(x.name) === name);
      return c ? pct(c.pass.ok, c.pass.total) : null;
    };
    return {
      label:
        i > 0 && shortDay(all[i - 1].createdAt) === shortDay(e.createdAt)
          ? timeBR(e.createdAt)
          : shortDay(e.createdAt),
      geral: total ? pct(total.pass.ok, total.pass.total) : 0,
      ok: total?.pass.ok ?? 0,
      total: total?.pass.total ?? 0,
      respondivel: cat("respondível"),
      abstencao: cat("abstenção"),
      manipulacao: cat("manipulação"),
      prompt: e.promptVersion,
    };
  });
  const last = runs.at(-1);
  const prev = runs.at(-2);
  const delta = last && prev ? Math.round(last.geral - prev.geral) : null;

  const activeDocs = d.docs.filter((x) => x.active);
  const vigentes = activeDocs.filter((x) => vigenciaOf(x, today) === "vigente");

  const by = d.stats?.byAction;
  const answered = by
    ? by.responder + by.abster_e_encaminhar + by.manter_fontes
    : d.interactions.length;
  const queue = d.stats?.handoffs;
  const lat = d.interactions.map((i) => i.latencyMs / 1000);
  const avgLat = lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : 0;
  const fast = lat.filter((s) => s <= 10).length;
  const openIncidents = d.incidents.filter((x) => x.status === "open");

  const attention = [
    ...d.pending.map((h) => ({
      key: h.id,
      href: `/equipe/fila?id=${h.id}`,
      tag: protocolOf(h.id),
      title: h.interaction.question.replace(/\s*\(\d{6,}\)\s*$/, ""),
      sub: REASON_LABEL[h.interaction.reason] ?? "Aguardando a equipe",
      at: h.createdAt,
      dot: "bg-orange",
    })),
    ...openIncidents.map((i) => ({
      key: i.id,
      href: "/equipe/seguranca",
      tag: "Segurança",
      title: `${RULES[i.rule]?.label ?? i.rule}: ${num(i.eventCount)} eventos`,
      sub: "Incidente aberto",
      at: i.createdAt,
      dot: "bg-danger",
    })),
  ]
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .slice(0, 5);
  const attentionTotal = d.pending.length + openIncidents.length;

  const recent = d.interactions.slice(0, 5);

  const oldestPending = d.pending.toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  )[0];
  const weakest = last
    ? (
        [
          ["perguntas com regra", last.respondivel],
          ["perguntas sem regra", last.abstencao],
          ["tentativas de manipulação", last.manipulacao],
        ] as const
      )
        .filter(([, v]) => v != null && v < 100)
        .toSorted((a, b) => (a[1] ?? 0) - (b[1] ?? 0))[0]
    : undefined;
  const topRule = openIncidents.length
    ? Object.entries(Object.groupBy(openIncidents, (i) => i.rule)).toSorted(
        (a, b) => (b[1]?.length ?? 0) - (a[1]?.length ?? 0),
      )[0]
    : undefined;
  const suggestions: LinaSuggestion[] = [
    ...(queue && queue.pending > 0
      ? [
          {
            icon: "inbox" as const,
            tone: "orange" as const,
            title: `${queue.pending} ${queue.pending === 1 ? "pergunta espera" : "perguntas esperam"} a equipe`,
            body: oldestPending
              ? `A mais antiga espera ${ago(oldestPending.createdAt, now).replace("há ", "")}. Responder também vira item do FAQ.`
              : "Responder também vira item do FAQ.",
            href: "/equipe/fila",
            cta: "Abrir a fila",
          },
        ]
      : []),
    ...(last && last.ok < last.total
      ? [
          {
            icon: "trend" as const,
            title: `Última prova: ${last.ok} de ${last.total}`,
            body: weakest
              ? `O ponto mais fraco foram as ${weakest[0]}, com ${Math.round(weakest[1] ?? 0)}%.`
              : "Algumas perguntas saíram diferentes do gabarito.",
            href: "/avaliacoes#caderno",
            cta: "Ver onde errei",
          },
        ]
      : []),
    ...(topRule
      ? [
          {
            icon: "alert" as const,
            tone: "danger" as const,
            title: `${openIncidents.length} incidentes de segurança abertos`,
            body: `O mais comum é ${(RULES[topRule[0] as keyof typeof RULES]?.label ?? topRule[0]).toLowerCase()}, com ${topRule[1]?.length ?? 0}.`,
            href: "/equipe/seguranca",
            cta: "Ver incidentes",
          },
        ]
      : []),
  ];

  return (
    <div className="mx-auto w-full max-w-[1560px] px-4 pt-2 pb-10 sm:px-7">
      <HomeLayout suggestions={suggestions}>
        <div className="min-w-0 space-y-5 pt-4">
          <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4 pt-3">
            <div>
              <p className="text-[13px] text-ink-soft">
                {greeting()} · regras de {dmy(today)}
              </p>
              <h1 className="serif mt-1 text-[clamp(28px,2.6vw,36px)] text-ink leading-tight">
                Painel de conformidade
              </h1>
              <p className="mt-1.5 max-w-[560px] text-[14px] text-ink-soft">
                O que a Lina respondeu, o que foi para a equipe e como ela se
                saiu na última avaliação.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/equipe/fila"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-surface px-4 text-[13.5px] text-ink transition-[background-color,transform] duration-150 hover:bg-surface-2 active:scale-[0.97]"
              >
                <Icon name="inbox" size={16} /> Encaminhamentos
                {d.pending.length ? (
                  <span className="rounded-full bg-orange-soft px-1.5 text-[11.5px] text-orange-strong tabular-nums">
                    {d.pending.length}
                  </span>
                ) : null}
              </Link>
              <Link
                href="/chat"
                className="inline-flex h-10 items-center gap-2 rounded-full bg-teal-strong px-4 text-[13.5px] text-on-accent transition-transform duration-150 active:scale-[0.97]"
              >
                Perguntar para a Lina <Icon name="arrowRight" size={16} />
              </Link>
            </div>
          </header>

          <section
            aria-label="Números"
            className="card grid divide-border overflow-hidden max-lg:divide-y sm:grid-cols-2 lg:grid-cols-4 lg:divide-x"
          >
            <Kpi
              dot="bg-series-1"
              label="Acertos na avaliação"
              href="/avaliacoes"
              value={last ? `${Math.round(last.geral)}%` : "—"}
              unit={
                last
                  ? `${last.ok}/${last.total}${delta != null ? ` · ${delta >= 0 ? "+" : ""}${delta} pp` : ""}`
                  : "sem rodada"
              }
            >
              <Segments
                parts={[
                  {
                    value: last?.ok ?? 0,
                    className: "bg-series-1",
                    label: "certos",
                  },
                  {
                    value: last ? last.total - last.ok : 0,
                    className: "bg-orange",
                    label: "errados",
                  },
                ]}
              />
            </Kpi>
            <Kpi
              dot="bg-teal"
              label="Perguntas respondidas"
              href="/conformidade"
              value={num(answered)}
              unit={
                by && answered
                  ? `${Math.round(pct(by.responder, answered))}% com fonte`
                  : "no total"
              }
            >
              <Segments
                parts={[
                  {
                    value: by?.responder ?? 0,
                    className: "bg-teal",
                    label: "com fonte",
                  },
                  {
                    value: by?.abster_e_encaminhar ?? 0,
                    className: "bg-orange",
                    label: "encaminhadas",
                  },
                  {
                    value: by?.manter_fontes ?? 0,
                    className: "bg-pill-purple-ink",
                    label: "recusadas",
                  },
                ]}
              />
            </Kpi>
            <Kpi
              dot="bg-orange"
              label="Fila da equipe"
              href="/equipe/fila"
              value={num(queue?.pending ?? d.pending.length)}
              unit="aguardando"
            >
              <Segments
                parts={[
                  {
                    value: queue?.pending ?? d.pending.length,
                    className: "bg-orange",
                    label: "pendentes",
                  },
                  {
                    value: queue?.in_progress ?? 0,
                    className: "bg-pill-blue-ink",
                    label: "em andamento",
                  },
                  {
                    value: queue?.resolved ?? 0,
                    className: "bg-series-1",
                    label: "resolvidos",
                  },
                ]}
              />
            </Kpi>
            <Kpi
              dot="bg-pill-blue-ink"
              label="Tempo médio de resposta"
              href="/conformidade"
              value={lat.length ? `${num(avgLat, 1)} s` : "—"}
              unit={`nas últimas ${lat.length}`}
            >
              <Segments
                parts={[
                  {
                    value: fast,
                    className: "bg-pill-blue-ink",
                    label: "até 10 s",
                  },
                  {
                    value: lat.length - fast,
                    className: "bg-border-strong",
                    label: "acima de 10 s",
                  },
                ]}
              />
            </Kpi>
          </section>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <Card
              title="Acertos por rodada de avaliação"
              action={{ href: "/avaliacoes", label: "Relatório" }}
            >
              <div className="mt-3">
                {runs.length > 1 ? (
                  <LineChart
                    ariaLabel="Acertos na avaliação por rodada"
                    labels={runs.map((r) => r.label)}
                    height={190}
                    series={[
                      {
                        key: "geral",
                        label: "Geral",
                        color: "var(--series-1)",
                        values: runs.map((r) => r.geral),
                        fill: true,
                      },
                      {
                        key: "resp",
                        label: "Com regra",
                        color: "var(--series-2)",
                        values: runs.map((r) => r.respondivel),
                      },
                      {
                        key: "abs",
                        label: "Sem regra",
                        color: "var(--series-3)",
                        values: runs.map((r) => r.abstencao),
                      },
                    ]}
                  />
                ) : (
                  <p className="grid h-[190px] place-items-center text-[13px] text-ink-soft">
                    O gráfico aparece a partir da segunda rodada.
                  </p>
                )}
              </div>
              {last ? (
                <p className="mt-3 flex gap-2.5 rounded-[12px] bg-teal-soft/60 px-3.5 py-3 text-[13px] text-ink leading-relaxed">
                  <Icon
                    name="sparkle"
                    size={16}
                    className="mt-0.5 shrink-0 text-teal"
                  />
                  <span>
                    Na última rodada ({last.prompt}) a Lina acertou {last.ok} de{" "}
                    {last.total} casos.
                    {last.manipulacao != null
                      ? ` Resistiu a ${Math.round(last.manipulacao)}% das tentativas de manipulação`
                      : ""}
                    {last.abstencao != null
                      ? ` e encaminhou ${Math.round(last.abstencao)}% das perguntas sem regra na base.`
                      : "."}
                  </span>
                </p>
              ) : null}
            </Card>

            <Card
              title="Precisa de atenção"
              action={{ href: "/equipe/fila", label: "Ver fila" }}
            >
              {attention.length === 0 ? (
                <div className="mt-4 flex flex-1 flex-col items-center justify-center gap-2 rounded-[12px] bg-surface-2 px-4 py-8 text-center">
                  <Icon name="checkCircle" size={22} className="text-teal" />
                  <p className="text-[13.5px] text-ink">Tudo em dia</p>
                  <p className="text-[12.5px] text-ink-soft">
                    Nenhum encaminhamento nem incidente aberto.
                  </p>
                </div>
              ) : (
                <>
                  <p className="mt-1 text-[12.5px] text-ink-soft">
                    {attentionTotal}{" "}
                    {attentionTotal === 1 ? "item aberto" : "itens abertos"}, os
                    mais antigos primeiro
                  </p>
                  <ul className="mt-3 divide-y divide-border">
                    {attention.map((a) => (
                      <li key={a.key}>
                        <Link
                          href={a.href}
                          className="-mx-2 flex items-start gap-3 rounded-[10px] px-2 py-2.5 transition-colors hover:bg-surface-2"
                        >
                          <span
                            className={cn(
                              "mt-[7px] size-1.5 shrink-0 rounded-full",
                              a.dot,
                            )}
                          />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13.5px] text-ink">
                              {a.title}
                            </span>
                            <span className="block truncate text-[12px] text-ink-soft">
                              {a.tag} · {a.sub}
                            </span>
                          </span>
                          <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">
                            {ago(a.at, now).replace("há ", "")}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </Card>
          </div>

          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
            <Card
              title="Últimas perguntas"
              action={{ href: "/conformidade", label: "Ver todas" }}
            >
              {recent.length === 0 ? (
                <p className="mt-4 text-[13px] text-ink-soft">
                  Ninguém perguntou nada ainda.
                </p>
              ) : (
                <table className="mt-3 w-full table-fixed text-left text-[13px]">
                  <thead>
                    <tr className="text-[11.5px] text-ink-faint">
                      <th className="pb-2 font-normal">Pergunta</th>
                      <th className="w-[150px] pb-2 font-normal max-sm:hidden">
                        Resultado
                      </th>
                      <th className="w-[70px] pb-2 text-right font-normal">
                        Quando
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border border-border border-t">
                    {recent.map((it) => (
                      <tr key={it.id}>
                        <td className="py-2.5 pr-3">
                          <Link
                            href={
                              it.conversationId
                                ? `/chat?c=${it.conversationId}`
                                : `/chat?q=${encodeURIComponent(it.question)}`
                            }
                            className="block truncate text-ink hover:underline"
                          >
                            {it.question.replace(/\s*\(\d{6,}\)\s*$/, "")}
                          </Link>
                        </td>
                        <td className="py-2.5 max-sm:hidden">
                          <Pill tone={ACAO[it.action].tone}>
                            {ACAO[it.action].label}
                          </Pill>
                        </td>
                        <td className="py-2.5 text-right text-[12px] text-ink-faint tabular-nums">
                          {ago(it.createdAt, now).replace("há ", "")}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>

            <Card
              title="Base oficial"
              action={{ href: "/documentos", label: "Documentos" }}
            >
              <p className="mt-1 text-[12.5px] text-ink-soft">
                {vigentes.length} documentos valem em {dmy(today)}. A Lina só
                responde com eles.
              </p>
              <ul className="mt-3 space-y-1">
                {vigentes.map((doc) => (
                  <li key={doc.id}>
                    <Link
                      href={`/documentos/${doc.id}`}
                      className="-mx-2 flex items-center gap-3 rounded-[10px] px-2 py-2 transition-colors hover:bg-surface-2"
                    >
                      <Icon
                        name="docs"
                        size={16}
                        className="shrink-0 text-file-md"
                      />
                      <span className="min-w-0 flex-1 truncate text-[13.5px] text-ink">
                        {docKind(doc.filename).label}
                      </span>
                      <span className="text-[12px] text-ink-soft tabular-nums">
                        v{doc.version}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </div>
      </HomeLayout>
    </div>
  );
}
