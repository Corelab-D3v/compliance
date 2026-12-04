import Link from "next/link";
import { connection } from "next/server";
import { type ReactNode, Suspense } from "react";
import { NAV_TAB } from "@/components/motion/transition-types";
import { DecisionChip } from "@/components/ui/decision-chip";
import { Icon } from "@/components/ui/icon";
import { REASON_LABEL } from "@/features/handoffs/types";
import { RULES } from "@/features/security/types";
import { cn } from "@/lib/cn";
import { docKind, protocolOf, todayInSaoPaulo } from "@/lib/documents";
import { ago, norm, pct } from "@/lib/format";
import { byTitle, dmy, vigenciaOf } from "@/lib/vigencia";
import { loadDashboard } from "../services/dashboard.service";
import { LinaMetrics, LinaMetricsSkeleton } from "./lina-metrics";

const SLA_HOURS = 24;

const num = (n: number, digits = 0) =>
  n.toLocaleString("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

const clean = (q: string) => q.replace(/\s*\(\d{6,}\)\s*$/, "");
const since = (iso: string, now: number) => ago(iso, now).replace("há ", "");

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

function Panel({
  title,
  href,
  children,
}: {
  title: string;
  href?: string;
  children: ReactNode;
}) {
  return (
    <details open className="group border-border border-b px-5 py-4">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[13px] text-ink-soft [&::-webkit-details-marker]:hidden">
        <span className="font-medium text-ink">{title}</span>
        <Icon
          name="chevronDown"
          size={15}
          className="text-ink-faint transition-transform duration-200 group-open:rotate-180"
        />
      </summary>
      <dl className="mt-3 space-y-2.5 text-[13px]">{children}</dl>
      {href ? (
        <Link
          href={href}
          transitionTypes={NAV_TAB}
          className="mt-3 inline-flex items-center gap-1 text-[12.5px] text-ink-soft hover:text-ink"
        >
          Abrir <Icon name="arrowRight" size={13} />
        </Link>
      ) : null}
    </details>
  );
}

function Prop({
  label,
  wrap,
  children,
}: {
  label: string;
  wrap?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="grid grid-cols-[110px_minmax(0,1fr)] items-baseline gap-3">
      <dt className="text-ink-faint">{label}</dt>
      <dd className={cn("min-w-0 text-ink", !wrap && "truncate")}>
        {children}
      </dd>
    </div>
  );
}

const Dot = ({ className }: { className: string }) => (
  <span
    className={cn(
      "mr-1.5 inline-block size-1.5 rounded-full align-middle",
      className,
    )}
  />
);

export async function HomePage() {
  const d = await loadDashboard();
  await connection();
  const now = Date.now();
  const today = todayInSaoPaulo();

  const runs = d.history.map((e) => {
    const total = e.summary.sets.find((s) => s.name === "total");
    const cat = (name: string) => {
      const c = e.summary.categories.find((x) => norm(x.name) === name);
      return c ? pct(c.pass.ok, c.pass.total) : null;
    };
    return {
      geral: total ? pct(total.pass.ok, total.pass.total) : 0,
      ok: total?.pass.ok ?? 0,
      total: total?.pass.total ?? 0,
      weakest: (
        [
          ["Com regra", cat("respondível")],
          ["Sem regra", cat("abstenção")],
          ["Manipulação", cat("manipulação")],
        ] as const
      )
        .filter(([, v]) => v != null && v < 100)
        .toSorted((a, b) => (a[1] ?? 0) - (b[1] ?? 0))[0],
      prompt: e.promptVersion,
    };
  });
  const last = runs.at(-1);
  const prev = runs.at(-2);
  const delta = last && prev ? Math.round(last.geral - prev.geral) : null;

  const activeDocs = d.docs.filter((x) => x.active);
  const by = d.stats?.byAction;
  const answered = by
    ? by.responder + by.abster_e_encaminhar + by.manter_fontes
    : d.interactions.length;
  const queue = d.stats?.handoffs;
  const lat = d.interactions.map((i) => i.latencyMs / 1000);
  const avgLat = lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : 0;
  const openIncidents = d.incidents.filter((x) => x.status === "open");
  const topRule = openIncidents.length
    ? Object.entries(Object.groupBy(openIncidents, (i) => i.rule)).toSorted(
        (a, b) => (b[1]?.length ?? 0) - (a[1]?.length ?? 0),
      )[0]
    : undefined;

  const pending = d.pending.toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const late = pending.filter(
    (h) => now - Date.parse(h.createdAt) > SLA_HOURS * 3_600_000,
  ).length;
  const attentionTotal = pending.length + d.openIncidents;
  const recent = d.interactions.slice(0, 6);
  const groups = byTitle(activeDocs).toSorted((a, b) => b.length - a.length);

  const weekday = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date());

  return (
    <div className="grid min-h-[calc(100dvh-60px)] lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="min-w-0 px-4 pt-6 pb-14 sm:px-8 sm:pt-8">
        <div className="mx-auto max-w-[820px]">
          <header className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-[13px] text-ink-faint first-letter:uppercase">
                {weekday}
              </p>
              <h1 className="display mt-1.5 text-[clamp(26px,2.6vw,34px)] text-ink leading-[1.1]">
                {greeting()}.{" "}
                {attentionTotal === 0
                  ? "Tudo em dia."
                  : `${attentionTotal} ${attentionTotal === 1 ? "coisa pede" : "coisas pedem"} você.`}
              </h1>
            </div>
            <div className="flex gap-2">
              <Link
                href="/chat"
                className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-border-strong bg-surface px-3.5 text-[13.5px] text-ink transition-colors hover:bg-surface-2"
              >
                <Icon name="chat" size={15} /> Testar a Lina
              </Link>
              <Link
                href="/equipe/fila"
                className="inline-flex h-9 items-center gap-2 rounded-[8px] bg-teal px-3.5 font-medium text-[13.5px] text-on-accent transition-colors hover:bg-teal-strong"
              >
                <Icon name="inbox" size={15} /> Abrir a fila
              </Link>
            </div>
          </header>

          <section aria-labelledby="agora" className="mt-8">
            <div className="flex items-center justify-between gap-3">
              <h2 id="agora" className="font-medium text-[14px] text-ink">
                Pede você agora
                <span className="ml-2 text-ink-faint tabular-nums">
                  {attentionTotal}
                </span>
              </h2>
              <Link
                href="/equipe/fila"
                className="text-[13px] text-ink-soft hover:text-ink"
              >
                Fila completa →
              </Link>
            </div>

            {attentionTotal === 0 ? (
              <div className="mt-3 rounded-[12px] border border-border px-6 py-10 text-center">
                <Icon
                  name="checkCircle"
                  size={22}
                  className="mx-auto text-success"
                />
                <p className="mt-3 font-medium text-[15px] text-ink">
                  Nada esperando por você
                </p>
                <p className="mt-1 text-[13.5px] text-ink-soft">
                  Nenhum encaminhamento nem incidente aberto.
                </p>
              </div>
            ) : (
              <ul className="mt-3 space-y-2.5">
                {openIncidents.slice(0, 2).map((i) => (
                  <li key={i.id}>
                    <Link
                      href={`/equipe/seguranca?status=open&id=${i.id}`}
                      className="group flex gap-3.5 rounded-[12px] border border-border bg-surface px-4 py-3.5 transition-colors hover:border-border-strong"
                    >
                      <span className="grid size-8 shrink-0 place-items-center rounded-full bg-danger/10 text-danger">
                        <Icon name="alert" size={15} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-baseline gap-x-2 text-[12.5px] text-ink-faint">
                          <span className="font-medium text-danger">
                            Segurança
                          </span>
                          {`há ${since(i.createdAt, now)}`}
                        </span>
                        <span className="mt-0.5 block text-[14.5px] text-ink">
                          {RULES[i.rule]?.label ?? i.rule}: {num(i.eventCount)}{" "}
                          eventos
                        </span>
                      </span>
                      <span className="self-center text-[13px] text-ink-soft group-hover:text-ink max-sm:hidden">
                        Revisar →
                      </span>
                    </Link>
                  </li>
                ))}
                {pending.slice(0, 5).map((h) => {
                  const hours = (now - Date.parse(h.createdAt)) / 3_600_000;
                  const over = hours > SLA_HOURS;
                  return (
                    <li key={h.id}>
                      <Link
                        href={`/equipe/fila?id=${h.id}`}
                        className="group flex gap-3.5 rounded-[12px] border border-border bg-surface px-4 py-3.5 transition-colors hover:border-border-strong"
                      >
                        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-3 font-medium text-[12px] text-ink-soft">
                          C
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-baseline gap-x-2 text-[12.5px] text-ink-faint">
                            <span className="font-medium text-ink-soft">
                              Cotista
                            </span>
                            <span className="font-mono">
                              {protocolOf(h.id)}
                            </span>
                            <span className={over ? "text-danger" : ""}>
                              {`espera ${since(h.createdAt, now)}`}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-[14.5px] text-ink">
                            {clean(h.interaction.question)}
                          </span>
                          <span className="mt-1 block text-[12.5px] text-ink-faint">
                            {REASON_LABEL[h.interaction.reason] ??
                              "Aguardando a equipe"}
                          </span>
                        </span>
                        <span className="self-center text-[13px] text-ink-soft group-hover:text-teal max-sm:hidden">
                          Responder →
                        </span>
                      </Link>
                    </li>
                  );
                })}
                {pending.length > 5 ? (
                  <li>
                    <Link
                      href="/equipe/fila"
                      className="block rounded-[12px] border border-border border-dashed px-4 py-3 text-center text-[13px] text-ink-soft hover:text-ink"
                    >
                      Mais {pending.length - 5} na fila
                    </Link>
                  </li>
                ) : null}
              </ul>
            )}
          </section>

          <Suspense fallback={<LinaMetricsSkeleton />}>
            <LinaMetrics />
          </Suspense>

          <section aria-labelledby="ultimas" className="mt-10">
            <div className="flex items-center justify-between gap-3">
              <h2 id="ultimas" className="font-medium text-[14px] text-ink">
                Últimas perguntas
              </h2>
              <Link
                href="/equipe/respostas"
                className="text-[13px] text-ink-soft hover:text-ink"
              >
                Todas as respostas →
              </Link>
            </div>
            {recent.length === 0 ? (
              <p className="mt-3 text-[13.5px] text-ink-soft">
                Ninguém perguntou nada ainda.
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-border border-border border-y">
                {recent.map((it) => (
                  <li key={it.id}>
                    <Link
                      href={`/equipe/respostas?id=${it.id}`}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 py-3 transition-colors hover:bg-surface-2 sm:grid-cols-[minmax(0,1fr)_150px_72px] sm:px-2"
                    >
                      <span className="truncate text-[14px] text-ink">
                        {clean(it.question)}
                      </span>
                      <DecisionChip
                        action={it.action}
                        short
                        className="max-sm:col-start-1 max-sm:row-start-2"
                      />
                      <span className="text-right text-[12px] text-ink-faint tabular-nums max-sm:row-span-2 max-sm:col-start-2 max-sm:row-start-1">
                        {since(it.createdAt, now)}
                        <span className="block">
                          {num(it.latencyMs / 1000, 1)} s
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <aside
        aria-label="Detalhes do dia"
        className="border-border bg-surface max-lg:border-t lg:sticky lg:top-[60px] lg:h-[calc(100dvh-60px)] lg:self-start lg:overflow-y-auto lg:border-l"
      >
        <p className="border-border border-b px-5 py-4 font-medium text-[14px] text-ink">
          Detalhes do dia
        </p>

        <Panel title="Fila" href="/equipe/fila">
          <Prop label="Esperando">
            <Dot className="bg-orange" />
            {num(queue?.pending ?? pending.length)}
          </Prop>
          <Prop label="Mais de 24 h">
            <span className={late ? "text-danger" : ""}>{num(late)}</span>
          </Prop>
          <Prop label="Em andamento">{num(queue?.in_progress ?? 0)}</Prop>
          <Prop label="Resolvidas">{num(queue?.resolved ?? 0)}</Prop>
          {pending[0] ? (
            <Prop label="Mais antiga">
              {`há ${since(pending[0].createdAt, now)}`}
            </Prop>
          ) : null}
        </Panel>

        <Panel title="A Lina até agora" href="/equipe/respostas">
          <Prop label="Perguntas">{num(answered)}</Prop>
          {d.stats && d.stats.abstentionRate !== null ? (
            <Prop label="Abstenção" wrap>
              <Link
                href="/equipe/respostas?action=abster_e_encaminhar"
                className="hover:underline"
              >
                <Dot className="bg-orange" />
                {num(d.stats.byAction.abster_e_encaminhar)} de{" "}
                {num(d.stats.total)} perguntas encaminhadas
              </Link>
              <span className="text-ink-faint">
                {" "}
                · {num(d.stats.abstentionRate * 100)}%
              </span>
            </Prop>
          ) : (
            <Prop label="Abstenção">
              <span className="text-ink-faint">nenhuma pergunta ainda</span>
            </Prop>
          )}
          {by && answered ? (
            <>
              <Prop label="Responderam">
                <Dot className="bg-success" />
                {num(by.responder)} · {Math.round(pct(by.responder, answered))}%
              </Prop>
              <Prop label="Recusadas">
                <Dot className="bg-danger" />
                {num(by.manter_fontes)} ·{" "}
                {Math.round(pct(by.manter_fontes, answered))}%
              </Prop>
            </>
          ) : null}
          {lat.length ? (
            <Prop label="Tempo médio">{num(avgLat, 1)} s por resposta</Prop>
          ) : null}
        </Panel>

        {last ? (
          <Panel title="Última avaliação" href="/avaliacoes">
            <Prop label="Nota">
              <span className="font-medium">{Math.round(last.geral)}%</span>
              <span className="text-ink-faint">
                {" "}
                · {last.ok} de {last.total}
              </span>
            </Prop>
            {delta != null ? (
              <Prop label="Variação">
                <span
                  className={
                    delta > 0 ? "text-success" : delta < 0 ? "text-danger" : ""
                  }
                >
                  {delta > 0 ? "+" : delta < 0 ? "−" : ""}
                  {Math.abs(delta)} pp
                </span>
              </Prop>
            ) : null}
            {last.weakest ? (
              <Prop label="Ponto fraco">
                {last.weakest[0]} · {Math.round(last.weakest[1] ?? 0)}%
              </Prop>
            ) : null}
            <Prop label="Rodada">{last.prompt}</Prop>
          </Panel>
        ) : null}

        <Panel title="Segurança" href="/equipe/seguranca">
          <Prop label="Abertos">
            <Dot className={d.openIncidents ? "bg-danger" : "bg-success"} />
            {num(d.openIncidents)}
          </Prop>
          {topRule ? (
            <Prop label="Mais comum">
              {RULES[topRule[0] as keyof typeof RULES]?.label ?? topRule[0]}
            </Prop>
          ) : null}
        </Panel>

        <Panel title="Base oficial" href="/documentos">
          {groups.map((g) => {
            const cur = g.find((x) => vigenciaOf(x, today) === "vigente");
            return (
              <Prop key={g[0].id} label={docKind(g[0].filename).label}>
                {cur ? (
                  <>
                    v{cur.version}
                    <span className="text-ink-faint">
                      {" "}
                      desde {dmy(cur.validFrom)}
                    </span>
                  </>
                ) : (
                  <span className="text-ink-faint">sem versão hoje</span>
                )}
              </Prop>
            );
          })}
        </Panel>
      </aside>
    </div>
  );
}
