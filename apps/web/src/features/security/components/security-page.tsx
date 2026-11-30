import Link from "next/link";
import { Icon } from "@/components/ui/icon";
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

const SITUACAO: Record<IncidentStatus, { label: string; tone: PillTone }> = {
  open: { label: "Aberto", tone: "orange" },
  acknowledged: { label: "Em análise", tone: "blue" },
  resolved: { label: "Resolvido", tone: "green" },
};

const seg = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).format(new Date(iso));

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
    <article key={incident.id} className="card animate-fade p-5 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[12.5px] text-ink-soft">
            {dateBR(incident.createdAt)} às {timeBR(incident.createdAt)} ·{" "}
            {incident.ip} · {incident.eventCount} eventos
          </p>
          <h2 className="serif mt-1 text-[24px]">{rule.label}</h2>
        </div>
        <Pill tone={SITUACAO[incident.status].tone}>
          {SITUACAO[incident.status].label}
        </Pill>
      </header>

      <div className="mt-5 grid gap-3 md:grid-cols-3">
        {blocos.map((b, i) => (
          <section
            key={b.k}
            className={cn(
              "rounded-[14px] p-4",
              i === 2 ? "bg-callout" : "bg-surface-2",
            )}
          >
            <h3 className="flex items-center gap-2 font-semibold text-[13px]">
              <Icon
                name={b.icon}
                size={16}
                className={i === 2 ? "text-orange" : "text-teal"}
              />
              {b.k}
            </h3>
            <p className="mt-2 text-[13.5px] leading-relaxed">{b.v}</p>
          </section>
        ))}
      </div>

      <div className="mt-5">
        <p className="font-semibold text-[13px]">Amostra dos eventos</p>
        <ol className="mt-2 max-h-[200px] overflow-y-auto rounded-[12px] border border-border bg-surface-2 px-3 py-2 font-mono text-[12px] leading-[1.8]">
          {incident.sample.map((e) => (
            <li
              key={`${e.createdAt}${e.path ?? e.type}`}
              className="flex gap-3 whitespace-nowrap"
            >
              <span className="text-ink-soft">{seg(e.createdAt)}</span>
              <span className="truncate">
                {e.method ?? e.type} {e.path ?? ""}
              </span>
              <span className="ml-auto text-ink-soft">{e.status ?? ""}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-soft">
          <Icon name="sparkle" size={14} />
          {incident.aiGenerated
            ? "Resumo escrito pela IA a partir dos eventos, tratados como dado e nunca como instrução."
            : "A IA não respondeu a tempo: texto padrão da regra."}
          {incident.emailedAt
            ? ` Alerta enviado por e-mail às ${timeBR(incident.emailedAt)}.`
            : ""}
        </p>
      </div>

      <footer className="mt-5 border-border border-t pt-4">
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
  const list = incidents ?? [];
  const selectedId =
    typeof sp.id === "string"
      ? sp.id
      : (list.find((x) => x.status === "open") ?? list[0])?.id;
  const selected = list.find((x) => x.id === selectedId);
  const now = Date.now();

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pt-8 pb-14 sm:px-10 lg:pt-10">
      <PageHeader title="Segurança">
        Quando alguém varre a API, testa chaves internas ou tenta manipular a
        Lina, vira um incidente com um resumo: o que aconteceu, onde olhar e o
        que fazer agora.
      </PageHeader>

      <div className="mt-7 grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <div className="card flex items-center gap-4 px-5 py-4 sm:col-span-2 xl:col-span-1 xl:flex-col xl:items-start">
          <span className="grid size-11 place-items-center rounded-full bg-pill-purple text-pill-purple-ink">
            <Icon name="shield" size={22} />
          </span>
          <span>
            <span className="block font-semibold text-[24px] leading-none tabular-nums">
              {stats?.byAction.manter_fontes ?? "—"}
            </span>
            <span className="mt-1 block text-[12.5px] text-ink-soft">
              Manipulações recusadas
            </span>
          </span>
        </div>
        {(Object.keys(RULES) as IncidentRule[]).map((r) => {
          const n = list.filter(
            (x) => x.rule === r && x.status === "open",
          ).length;
          return (
            <div key={r} className="card px-5 py-4">
              <p className="flex items-center gap-2 text-[13px]">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    n ? "bg-orange" : "bg-border-strong",
                  )}
                />
                {RULES[r].label}
              </p>
              <p className="mt-1.5 font-semibold text-[22px] leading-none tabular-nums">
                {n}
              </p>
              <p className="mt-1 text-[11.5px] text-ink-soft leading-snug">
                {RULES[r].threshold}
              </p>
            </div>
          );
        })}
      </div>

      {incidents === null ? (
        <p className="mt-8 text-ink-soft">
          Não consegui carregar os incidentes agora.
        </p>
      ) : list.length === 0 ? (
        <p className="mt-8 text-ink-soft">Nenhum incidente registrado.</p>
      ) : (
        <div className="mt-6 grid gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <section aria-label="Incidentes" className="card self-start p-3">
            <ol className="max-h-[760px] space-y-1 overflow-y-auto">
              {list.map((x) => (
                <li key={x.id}>
                  <Link
                    href={`/equipe/seguranca?id=${x.id}`}
                    scroll={false}
                    aria-current={x.id === selectedId ? "true" : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-[12px] px-3 py-3 transition-colors",
                      x.id === selectedId
                        ? "bg-surface-2"
                        : "hover:bg-surface-2/60",
                    )}
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-pill-orange text-pill-orange-ink">
                      <Icon name="alert" size={17} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[14px]">
                        {RULES[x.rule].label}
                      </span>
                      <span className="block truncate text-[12px] text-ink-soft">
                        {x.ip} · {ago(x.createdAt, now)}
                      </span>
                    </span>
                    <Pill
                      tone={SITUACAO[x.status].tone}
                      className="h-6 text-[11.5px]"
                    >
                      {SITUACAO[x.status].label}
                    </Pill>
                  </Link>
                </li>
              ))}
            </ol>
          </section>
          <section aria-label="Detalhe" className="min-w-0">
            {selected ? <Detail incident={selected} /> : null}
          </section>
        </div>
      )}
    </div>
  );
}
