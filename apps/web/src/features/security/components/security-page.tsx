import Link from "next/link";
import { connection } from "next/server";
import { z } from "zod";
import { Icon, type IconName } from "@/components/ui/icon";
import { Pager, pageParam } from "@/components/ui/pager";
import { PeriodFilter } from "@/components/ui/period-filter";
import { Pill, type PillTone } from "@/components/ui/pill";
import { AdminOnly } from "@/features/auth/components/admin-only";
import { getStats } from "@/features/handoffs/services/handoffs.service";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { type DayRange, parseRange, rangeParams } from "@/lib/day-range";
import { todayInSaoPaulo } from "@/lib/documents";
import { ago, dateBR, timeBR } from "@/lib/format";
import {
  countIncidents,
  getIncident,
  listIncidentPage,
  listIncidents,
} from "../services/incidents.service";
import {
  type Incident,
  type IncidentRule,
  type IncidentStatus,
  RULES,
} from "../types";
import { StatusButtons } from "./status-buttons";

const SITUACAO: Record<
  IncidentStatus,
  { label: string; tab: string; tone: PillTone }
> = {
  open: { label: "Aberto", tab: "Abertos", tone: "orange" },
  acknowledged: { label: "Em análise", tab: "Em análise", tone: "blue" },
  resolved: { label: "Resolvido", tab: "Resolvidos", tone: "green" },
};

const RULE_ICON: Record<IncidentRule, IconName> = {
  varredura: "search",
  forca_bruta: "bolt",
  abuso: "refresh",
  ataque_assistente: "shield",
  upload_suspeito: "upload",
};

const seg = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(iso));

const LIMIT = 20;

function href(p: {
  status?: string;
  rule?: string;
  page?: number;
  id?: string;
  range?: DayRange;
}) {
  const q = new URLSearchParams(rangeParams(p.range));
  if (p.status) q.set("status", p.status);
  if (p.rule) q.set("rule", p.rule);
  if (p.page && p.page > 1) q.set("page", String(p.page));
  if (p.id) q.set("id", p.id);
  const s = q.toString();
  return `/equipe/seguranca${s ? `?${s}` : ""}`;
}

function Detail({ incident, back }: { incident: Incident; back: string }) {
  const rule = RULES[incident.rule];
  const blocos = [
    { k: "O que aconteceu", v: incident.summary, icon: "eye" as const },
    { k: "Onde olhar", v: incident.whereToLook, icon: "search" as const },
    {
      k: "O que fazer agora",
      v: incident.immediateAction,
      icon: "bolt" as const,
    },
  ];
  return (
    <article
      key={incident.id}
      className="animate-fade overflow-hidden rounded-[14px] border border-border bg-surface"
    >
      <header className="border-border border-b p-5 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-faint">
          <span className="font-mono text-ink-soft">{incident.ip}</span>
          <span aria-hidden="true">·</span>
          <span>
            {dateBR(incident.createdAt)} às {timeBR(incident.createdAt)}
          </span>
          <span aria-hidden="true">·</span>
          <span>{incident.eventCount} eventos</span>
          <Pill
            tone={SITUACAO[incident.status].tone}
            className="ml-auto h-6 px-2.5 text-[12px]"
          >
            <span className="size-1.5 rounded-full bg-current" />
            {SITUACAO[incident.status].label}
          </Pill>
        </div>
        <h2 className="mt-2 font-semibold text-[22px] text-ink leading-tight">
          {rule.label}
        </h2>
        <p className="mt-1 text-[13px] text-ink-soft">
          Regra: {rule.threshold}
        </p>
      </header>

      <ol className="divide-y divide-border">
        {blocos.map((b, i) => (
          <li
            key={b.k}
            className={cn(
              "grid gap-x-4 gap-y-1 px-5 py-4 sm:grid-cols-[180px_minmax(0,1fr)] sm:px-6",
              i === 2 && "bg-orange-soft/40",
            )}
          >
            <h3 className="flex items-center gap-2 self-start font-medium text-[13px] text-ink sm:pt-0.5">
              <Icon
                name={b.icon}
                size={16}
                className={i === 2 ? "text-orange" : "text-teal"}
              />
              {b.k}
            </h3>
            <p className="text-[14px] text-ink leading-relaxed">{b.v}</p>
          </li>
        ))}
      </ol>

      <div className="border-border border-t px-5 py-4 sm:px-6">
        <div className="flex items-baseline justify-between">
          <p className="font-medium text-[13px] text-ink">
            Amostra dos eventos
          </p>
          <p className="text-[12px] text-ink-faint">
            {incident.sample.length} de {incident.eventCount}
          </p>
        </div>
        <div className="mt-2 max-h-[240px] overflow-auto rounded-[12px] border border-border">
          <table className="w-full font-mono text-[12px]">
            <thead className="sticky top-0 bg-surface-2 text-left text-ink-faint">
              <tr>
                <th className="px-3 py-1.5 font-normal">Hora</th>
                <th className="px-3 py-1.5 font-normal">Requisição</th>
                <th className="px-3 py-1.5 text-right font-normal">Resposta</th>
              </tr>
            </thead>
            <tbody>
              {incident.sample.map((e) => (
                <tr
                  key={`${e.createdAt}${e.path ?? e.type}`}
                  className="border-border border-t"
                >
                  <td className="whitespace-nowrap px-3 py-1.5 text-ink-faint">
                    {seg(e.createdAt)}
                  </td>
                  <td className="max-w-0 truncate px-3 py-1.5 text-ink">
                    <span className="text-ink-soft">{e.method ?? e.type}</span>{" "}
                    {e.path ?? ""}
                  </td>
                  <td
                    className={cn(
                      "px-3 py-1.5 text-right tabular-nums",
                      e.status && e.status >= 400
                        ? "text-orange-strong"
                        : "text-ink-soft",
                    )}
                  >
                    {e.status ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 flex items-start gap-2 text-[12.5px] text-ink-soft">
          <Icon name="sparkle" size={14} className="mt-0.5" />
          <span>
            {incident.aiGenerated
              ? "Resumo escrito pela IA a partir dos eventos, tratados como dado e nunca como instrução."
              : "A IA não respondeu a tempo: texto padrão da regra."}
            {incident.emailedAt
              ? ` Alerta enviado por e-mail às ${timeBR(incident.emailedAt)}.`
              : ""}
          </span>
        </p>
      </div>

      <footer className="border-border border-t bg-surface-2/50 px-5 py-4 sm:px-6">
        <AdminOnly
          fallback={
            <StatusButtons
              id={incident.id}
              status={incident.status}
              back={back}
              readOnly
            />
          }
        >
          <StatusButtons
            key={`${incident.id}${incident.status}`}
            id={incident.id}
            status={incident.status}
            back={back}
          />
        </AdminOnly>
      </footer>
    </article>
  );
}

/** Segurança: varreduras, chaves erradas e tentativas de manipular a Lina, em português. */
export async function SecurityPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const statuses = Object.keys(SITUACAO) as IncidentStatus[];
  const status = statuses.includes(sp.status as IncidentStatus)
    ? (sp.status as IncidentStatus)
    : "open";
  const rule =
    typeof sp.rule === "string" && sp.rule in RULES
      ? (sp.rule as IncidentRule)
      : undefined;
  const page = pageParam(sp.page);
  const askedId = typeof sp.id === "string" ? sp.id : undefined;
  const id = z.uuid().safeParse(askedId).data;
  const range = parseRange(sp);
  const link = (p: Parameters<typeof href>[0]) => href({ ...p, range });

  // Lista e contagens filtradas na API (no período, se houver); os 50 recentes só alimentam a visão geral
  const [all, list, counts, stats] = await Promise.all([
    listIncidents(range),
    listIncidentPage({ status, page, limit: LIMIT, range }),
    Promise.all(statuses.map((st) => countIncidents(st, range))).then(
      (n) =>
        Object.fromEntries(statuses.map((st, i) => [st, n[i]])) as Record<
          IncidentStatus,
          number
        >,
    ),
    getStats(),
  ]);
  const selectedId = askedId ? id : list.data[0]?.id;
  const selected = selectedId
    ? await getIncident(selectedId).catch(nullIfNotFound)
    : null;
  await connection();
  const now = Date.now();
  const today = todayInSaoPaulo();
  const last = all.find((x) => x.status === "open");

  const DAYS = 14;
  const dayMs = 86_400_000;
  // Com período, o gráfico termina no último dia dele
  const end = range ? Date.parse(`${range.to}T12:00:00Z`) : now;
  const startDay = Math.floor(end / dayMs) - (DAYS - 1);
  const daily = Array.from({ length: DAYS }, () => 0);
  for (const x of all) {
    if (rule && x.rule !== rule) continue;
    const i = Math.floor(Date.parse(x.createdAt) / dayMs) - startDay;
    if (i >= 0 && i < DAYS) daily[i] += x.eventCount;
  }
  const peak = Math.max(1, ...daily);
  const W = 600;
  const H = 120;
  const pts = daily.map((v, i) => [
    (i / (DAYS - 1)) * W,
    H - 6 - (v / peak) * (H - 16),
  ]);
  const line = pts
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const area = `${line} L${W} ${H} L0 ${H} Z`;
  const dayLabel = (i: number) =>
    new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      timeZone: "America/Sao_Paulo",
    }).format(new Date((startDay + i) * dayMs + dayMs / 2));
  const totalEvents = daily.reduce((a, b) => a + b, 0);

  const metrics = [
    {
      key: undefined,
      label: "Todos",
      n: all.length,
      icon: "shield" as IconName,
    },
    ...(Object.keys(RULES) as IncidentRule[]).map((r) => ({
      key: r,
      label: RULES[r].label,
      n: all.filter((x) => x.rule === r).length,
      icon: RULE_ICON[r],
    })),
  ];

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[13px] text-ink-faint">
            {counts.open === 1
              ? "1 incidente aberto"
              : `${counts.open} incidentes abertos`}
            {last ? ` · o último ${ago(last.createdAt, now)}` : ""}
          </p>
          <h1 className="display mt-1.5 text-[clamp(26px,2.6vw,34px)] text-ink leading-[1.1]">
            Segurança
          </h1>
          <p className="mt-2 max-w-[70ch] text-[14px] text-ink-soft">
            Quando alguém varre a API, testa chaves internas ou tenta manipular
            a Lina, vira um incidente com o que aconteceu, onde olhar e o que
            fazer agora.
          </p>
        </div>
        {/* O período vale para a página toda: visão geral, regras e alertas */}
        <PeriodFilter
          path="/equipe/seguranca"
          params={{ status, rule }}
          value={range}
          today={today}
        />
      </header>

      <section
        aria-label="Visão geral"
        className="mt-6 grid overflow-hidden rounded-[14px] border border-border bg-surface lg:grid-cols-[220px_minmax(0,1fr)]"
      >
        <div className="flex flex-col justify-between gap-5 border-border bg-teal-soft/40 p-5 max-lg:border-b lg:border-r">
          <div>
            <span className="grid size-11 place-items-center rounded-[12px] bg-surface text-teal shadow-sm">
              <Icon name="shield" size={22} />
            </span>
            <p className="mt-3 font-medium text-[15px] text-ink">
              Proteção ativa
            </p>
            <p className="mt-0.5 text-[12.5px] text-ink-soft">
              5 regras olhando cada IP, minuto a minuto
            </p>
          </div>
          <dl className="space-y-2 text-[13px]">
            <div className="flex justify-between gap-3">
              <dt className="text-ink-soft">Manipulações recusadas</dt>
              <dd className="font-medium text-ink tabular-nums">
                {stats?.byAction.manter_fontes ?? "—"}
              </dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-ink-soft">Abertos agora</dt>
              <dd
                className={cn(
                  "font-medium tabular-nums",
                  counts.open ? "text-orange-strong" : "text-ink",
                )}
              >
                {counts.open}
              </dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0">
          <nav
            aria-label="Regras"
            className="flex overflow-x-auto border-border border-b [scrollbar-width:none]"
          >
            {metrics.map((m) => {
              const on = rule === m.key;
              return (
                <Link
                  key={m.label}
                  href={link({ status, rule: m.key })}
                  scroll={false}
                  aria-current={on ? "true" : undefined}
                  className={cn(
                    "relative min-w-[118px] flex-1 border-border px-4 py-3.5 transition-colors not-last:border-r",
                    on ? "bg-surface" : "bg-surface-2/50 hover:bg-surface",
                  )}
                >
                  <span className="flex items-center gap-1.5 whitespace-nowrap text-[12.5px] text-ink-soft">
                    <Icon name={m.icon} size={13} />
                    {m.label}
                  </span>
                  <span className="mt-1 block font-semibold text-[22px] text-ink tabular-nums">
                    {m.n}
                  </span>
                  {on ? (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 bg-ink" />
                  ) : null}
                </Link>
              );
            })}
          </nav>
          <div className="p-5">
            <div className="flex items-baseline justify-between gap-3 text-[12.5px] text-ink-faint">
              <span>
                Eventos por dia{rule ? ` · ${RULES[rule].label}` : ""} ·{" "}
                {range ? "no período" : "50 incidentes mais recentes"}
              </span>
              <span className="tabular-nums">{totalEvents} em 14 dias</span>
            </div>
            <svg
              viewBox={`0 0 ${W} ${H}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={`Eventos por dia nos últimos 14 dias: ${totalEvents} no total`}
              className="mt-3 h-[120px] w-full overflow-visible"
            >
              {[0.25, 0.5, 0.75].map((f) => (
                <line
                  key={f}
                  x1="0"
                  x2={W}
                  y1={H * f}
                  y2={H * f}
                  stroke="var(--border)"
                  strokeDasharray="3 4"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
              <path d={area} fill="var(--teal-soft)" />
              <path
                d={line}
                fill="none"
                stroke="var(--teal)"
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div className="mt-1.5 flex justify-between text-[11.5px] text-ink-faint tabular-nums">
              <span>{dayLabel(0)}</span>
              <span>{dayLabel(Math.floor(DAYS / 2))}</span>
              <span>{range ? dayLabel(DAYS - 1) : "hoje"}</span>
            </div>
          </div>
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[400px_minmax(0,1fr)]">
        <section
          aria-labelledby="alertas"
          className="flex max-h-[520px] flex-col self-start overflow-hidden rounded-[14px] border border-border bg-surface lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh/var(--zoom,1)-92px)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-border border-b px-4 py-3">
            <h2 id="alertas" className="font-medium text-[14px] text-ink">
              Alertas
            </h2>
            <nav aria-label="Situação" className="flex gap-1">
              {statuses.map((st) => {
                const on = st === status;
                return (
                  <Link
                    key={st}
                    href={link({ status: st, rule })}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full px-2.5 text-[12px] transition-colors",
                      on
                        ? "bg-inverse text-on-inverse"
                        : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    {SITUACAO[st].tab}
                    <span className="tabular-nums opacity-70">
                      {counts[st]}
                    </span>
                  </Link>
                );
              })}
            </nav>
          </div>
          {list.data.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-[12px] bg-surface-2 text-ink-soft">
                <Icon name="shield" size={22} />
              </span>
              <p className="mt-4 font-medium text-[14.5px] text-ink">
                {page > 1
                  ? "Esta página está vazia"
                  : range
                    ? "Nada neste período"
                    : status === "open"
                      ? "Nada aberto agora"
                      : `Nenhum incidente ${SITUACAO[status].label.toLowerCase()}`}
              </p>
              <p className="mt-1 text-[13px] text-ink-soft">
                {page > 1
                  ? "A lista encolheu desde que você abriu."
                  : range
                    ? "Escolha outras datas ou veja todos os incidentes."
                    : status === "open"
                      ? "Novas detecções chegam sozinhas, com e-mail para a equipe."
                      : "Mude a situação para ver os outros."}
              </p>
              {page > 1 || range ? (
                <Link
                  href={
                    page > 1 ? link({ status, rule }) : href({ status, rule })
                  }
                  scroll={false}
                  className="mt-4 inline-flex h-8 items-center rounded-full border border-border px-3.5 text-[13px] text-ink-soft transition-colors hover:border-border-strong hover:text-ink"
                >
                  {page > 1 ? "Voltar à primeira página" : "Limpar período"}
                </Link>
              ) : null}
            </div>
          ) : (
            <ol className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {list.data.map((x) => {
                const on = x.id === selectedId;
                return (
                  <li key={x.id}>
                    <Link
                      href={link({ status, rule, page, id: x.id })}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      className={cn(
                        "grid grid-cols-[minmax(0,1fr)_auto_44px] items-center gap-3 px-4 py-3 transition-colors",
                        on ? "bg-surface-2" : "hover:bg-surface-2/60",
                      )}
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-[13.5px] text-ink">
                          {RULES[x.rule].label}
                        </span>
                        <span className="block truncate text-[12px] text-ink-faint">
                          <span className="font-mono">{x.ip}</span> ·{" "}
                          {ago(x.createdAt, now)}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11.5px]",
                          x.status === "open"
                            ? "bg-orange-soft text-orange-strong"
                            : x.status === "acknowledged"
                              ? "bg-teal-soft text-teal-strong"
                              : "bg-surface-3 text-ink-soft",
                        )}
                      >
                        <Icon
                          name={
                            x.status === "open"
                              ? "alert"
                              : x.status === "acknowledged"
                                ? "eye"
                                : "checkCircle"
                          }
                          size={12}
                        />
                        {SITUACAO[x.status].label}
                      </span>
                      <span className="text-right text-[12.5px] text-ink-soft tabular-nums">
                        <span className="sr-only">eventos: </span>
                        {x.eventCount}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          <Pager
            page={page}
            totalPages={list.meta.totalPages}
            href={(p) => link({ status, rule, page: p })}
            label="Páginas de alertas"
            className="border-border border-t px-2 py-1.5"
          />
        </section>
        <section aria-label="Detalhe" className="min-w-0">
          {selected ? (
            <Detail
              incident={selected}
              back={link({ status, rule, page, id: selected.id })}
            />
          ) : (
            <div className="grid h-64 place-items-center rounded-[14px] border border-border bg-surface px-6 text-center text-[14px] text-ink-soft">
              {askedId
                ? "Não achei esse incidente. Confira o link."
                : "Escolha um incidente na lista."}
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="regras" className="mt-8">
        <h2 id="regras" className="font-medium text-[14px] text-ink">
          Regras de detecção
        </h2>
        <div className="mt-3 overflow-hidden rounded-[14px] border border-border bg-surface">
          <table className="w-full text-left text-[13px]">
            <thead className="bg-surface-2 text-[12px] text-ink-faint">
              <tr>
                <th className="px-4 py-2 font-normal">Regra</th>
                <th className="px-4 py-2 font-normal max-sm:hidden">
                  Quando dispara
                </th>
                <th className="px-4 py-2 text-right font-normal">
                  {range ? "No período" : "Nos 50 recentes"}
                </th>
              </tr>
            </thead>
            <tbody>
              {(Object.keys(RULES) as IncidentRule[]).map((r) => (
                <tr key={r} className="border-border border-t">
                  <td className="px-4 py-2.5 text-ink">
                    <span className="flex items-center gap-2">
                      <Icon
                        name={RULE_ICON[r]}
                        size={14}
                        className="text-ink-faint"
                      />
                      {RULES[r].label}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-ink-soft max-sm:hidden">
                    {RULES[r].threshold}
                  </td>
                  <td className="px-4 py-2.5 text-right text-ink tabular-nums">
                    {all.filter((x) => x.rule === r).length}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
