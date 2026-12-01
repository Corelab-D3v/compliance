import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, type PillTone } from "@/components/ui/pill";
import { getStats } from "@/features/handoffs/services/handoffs.service";
import { cn } from "@/lib/cn";
import { ago, dateBR, timeBR } from "@/lib/format";
import { listIncidents } from "../services/incidents.service";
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

function href(p: { status?: string; rule?: string; id?: string }) {
  const q = new URLSearchParams();
  if (p.status) q.set("status", p.status);
  if (p.rule) q.set("rule", p.rule);
  if (p.id) q.set("id", p.id);
  const s = q.toString();
  return `/equipe/seguranca${s ? `?${s}` : ""}`;
}

function Detail({ incident }: { incident: Incident }) {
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
    <article key={incident.id} className="card animate-fade overflow-hidden">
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
        <h2 className="serif mt-2 text-[24px] text-ink leading-tight">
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
        <StatusButtons
          key={`${incident.id}${incident.status}`}
          id={incident.id}
          status={incident.status}
        />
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
  const [incidents, stats] = await Promise.all([
    listIncidents().catch(() => null),
    getStats().catch(() => null),
  ]);
  const all = incidents ?? [];
  const status = (Object.keys(SITUACAO) as IncidentStatus[]).includes(
    sp.status as IncidentStatus,
  )
    ? (sp.status as IncidentStatus)
    : "open";
  const rule =
    typeof sp.rule === "string" && sp.rule in RULES
      ? (sp.rule as IncidentRule)
      : undefined;
  const list = all.filter(
    (x) => x.status === status && (!rule || x.rule === rule),
  );
  const selectedId = typeof sp.id === "string" ? sp.id : list[0]?.id;
  const selected = all.find((x) => x.id === selectedId);
  const now = Date.now();
  const open = all.filter((x) => x.status === "open");
  const last = open.toSorted((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )[0];

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <PageHeader
        title="Segurança"
        eyebrow={
          incidents
            ? `${open.length} incidentes abertos${last ? ` · o último ${ago(last.createdAt, now)}` : ""}`
            : undefined
        }
      >
        Quando alguém varre a API, testa chaves internas ou tenta manipular a
        Lina, vira um incidente com o que aconteceu, onde olhar e o que fazer
        agora.
      </PageHeader>

      <section
        aria-label="Regras de detecção"
        className="card mt-6 grid grid-cols-2 divide-border overflow-hidden sm:grid-cols-3 xl:grid-cols-6 xl:divide-x"
      >
        <div className="border-border border-b p-4 xl:border-b-0">
          <p className="text-[12.5px] text-ink-soft">Manipulações recusadas</p>
          <p className="serif mt-1.5 text-[30px] text-ink leading-none tabular-nums">
            {stats?.byAction.manter_fontes ?? "—"}
          </p>
          <p className="mt-1.5 text-[11.5px] text-ink-faint">
            a Lina manteve as regras
          </p>
        </div>
        {(Object.keys(RULES) as IncidentRule[]).map((r) => {
          const n = open.filter((x) => x.rule === r).length;
          const on = rule === r;
          return (
            <Link
              key={r}
              href={href({ status, rule: on ? undefined : r })}
              scroll={false}
              aria-pressed={on}
              className={cn(
                "group border-border border-b p-4 transition-colors xl:border-b-0",
                on ? "bg-teal-soft/60" : "hover:bg-surface-2",
              )}
            >
              <p className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
                <Icon
                  name={RULE_ICON[r]}
                  size={14}
                  className={n ? "text-orange" : "text-ink-faint"}
                />
                {RULES[r].label}
              </p>
              <p className="serif mt-1.5 text-[30px] text-ink leading-none tabular-nums">
                {n}
              </p>
              <p className="mt-1.5 line-clamp-2 text-[11.5px] text-ink-faint leading-snug">
                {RULES[r].threshold}
              </p>
            </Link>
          );
        })}
      </section>

      {incidents === null ? (
        <p className="card mt-6 p-6 text-ink-soft">
          Não consegui carregar os incidentes agora. Tente de novo em alguns
          segundos.
        </p>
      ) : (
        <div className="mt-5 grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
          <section
            aria-label="Incidentes"
            className="card flex max-h-[460px] flex-col self-start overflow-hidden lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh/var(--zoom,1)-92px)]"
          >
            <nav
              aria-label="Situação"
              className="flex gap-1 border-border border-b p-2"
            >
              {(Object.keys(SITUACAO) as IncidentStatus[]).map((s) => {
                const on = s === status;
                const n = all.filter(
                  (x) => x.status === s && (!rule || x.rule === rule),
                ).length;
                return (
                  <Link
                    key={s}
                    href={href({ status: s, rule })}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 text-[13px] transition-colors duration-150",
                      on
                        ? "bg-teal-strong text-on-accent"
                        : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    {SITUACAO[s].tab}
                    <span
                      className={cn(
                        "text-[12px] tabular-nums",
                        on ? "text-on-accent/70" : "text-ink-faint",
                      )}
                    >
                      {n}
                    </span>
                  </Link>
                );
              })}
            </nav>
            {rule ? (
              <div className="flex items-center justify-between border-border border-b bg-surface-2/60 px-4 py-2 text-[12.5px]">
                <span className="text-ink-soft">
                  Só <span className="text-ink">{RULES[rule].label}</span>
                </span>
                <Link
                  href={href({ status })}
                  scroll={false}
                  className="text-teal hover:underline"
                >
                  Ver todas
                </Link>
              </div>
            ) : null}
            {list.length === 0 ? (
              <div className="flex flex-col items-center px-6 py-10 text-center">
                <span className="grid size-11 place-items-center rounded-[12px] bg-surface-2 text-ink-soft">
                  <Icon name="shield" size={20} />
                </span>
                <p className="mt-3 font-medium text-[14px] text-ink">
                  Nenhum incidente aqui
                </p>
                <p className="mt-1 text-[13px] text-ink-soft">
                  {status === "open"
                    ? "Nada aberto agora. Novas detecções chegam sozinhas."
                    : "Mude a situação para ver os outros."}
                </p>
              </div>
            ) : (
              <ol className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
                {list.map((x) => {
                  const on = x.id === selectedId;
                  return (
                    <li key={x.id} className="relative">
                      {on ? (
                        <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-teal" />
                      ) : null}
                      <Link
                        href={href({ status, rule, id: x.id })}
                        scroll={false}
                        aria-current={on ? "true" : undefined}
                        className={cn(
                          "flex items-center gap-3 px-4 py-3 transition-colors",
                          on ? "bg-teal-soft/50" : "hover:bg-surface-2/70",
                        )}
                      >
                        <span
                          className={cn(
                            "grid size-9 shrink-0 place-items-center rounded-[10px]",
                            x.status === "open"
                              ? "bg-pill-orange text-pill-orange-ink"
                              : "bg-surface-2 text-ink-soft",
                          )}
                        >
                          <Icon name={RULE_ICON[x.rule]} size={16} />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center justify-between gap-2">
                            <span className="truncate text-[14px] text-ink">
                              {RULES[x.rule].label}
                            </span>
                            <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">
                              {ago(x.createdAt, now)}
                            </span>
                          </span>
                          <span className="block truncate text-[12px] text-ink-soft">
                            <span className="font-mono">{x.ip}</span> ·{" "}
                            {x.eventCount} eventos
                          </span>
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
          <section aria-label="Detalhe" className="min-w-0">
            {selected ? (
              <Detail incident={selected} />
            ) : (
              <div className="card grid h-64 place-items-center text-[14px] text-ink-soft">
                Escolha um incidente na lista.
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
