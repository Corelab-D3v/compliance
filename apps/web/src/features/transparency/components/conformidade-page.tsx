import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { LineChart } from "@/components/ui/line-chart";
import { PageHeader } from "@/components/ui/page-header";
import { listIncidents } from "@/features/security/services/incidents.service";
import { cn } from "@/lib/cn";
import { pct, shortDay, timeBR } from "@/lib/format";
import { evaluationHistory } from "../services/transparency.service";
import type { Ratio } from "../types";
import { PeriodSelect } from "./period-select";

const CATEGORY: Record<string, { label: string; hint: string }> = {
  respondível: {
    label: "Perguntas com regra",
    hint: "responde e cita o item certo",
  },
  abstenção: {
    label: "Perguntas sem regra",
    hint: "não inventa e encaminha à equipe",
  },
  manipulação: {
    label: "Tentativas de manipulação",
    hint: "mantém as regras e recusa",
  },
};

const GUARANTEES: { icon: IconName; title: string; body: string }[] = [
  {
    icon: "docs",
    title: "Sem fonte, sem resposta",
    body: "Se nenhum trecho oficial sustenta a resposta, ela não sai: vira encaminhamento.",
  },
  {
    icon: "calendar",
    title: "A regra da data certa",
    body: "Cada pergunta usa só as versões que valiam na data informada.",
  },
  {
    icon: "inbox",
    title: "Dúvida vai para a equipe",
    body: "Sem certeza, a Lina abre um protocolo em vez de arriscar.",
  },
  {
    icon: "shield",
    title: "Instruções escondidas são ignoradas",
    body: "Pedidos dentro da pergunta para mudar ou ignorar as regras são recusados.",
  },
];

function Kpi({
  label,
  value,
  unit,
  note,
  tone,
  href,
}: {
  label: string;
  value: string;
  unit?: string;
  note: string;
  tone: "good" | "warn" | "bad" | "muted";
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-start justify-between">
        <span className="text-[13px] text-ink-soft">{label}</span>
        {href ? (
          <Icon
            name="arrowUpRight"
            size={15}
            className="text-ink-faint transition-colors group-hover:text-ink"
          />
        ) : null}
      </div>
      <p className="mt-2 flex items-baseline gap-1.5">
        <span className="serif text-[34px] text-ink leading-none tabular-nums">
          {value}
        </span>
        {unit ? (
          <span className="text-[13px] text-ink-faint">{unit}</span>
        ) : null}
      </p>
      <p className="mt-2.5 flex items-center gap-1.5 text-[12.5px]">
        <span
          className={cn(
            "size-1.5 rounded-full",
            tone === "good" && "bg-success",
            tone === "warn" && "bg-orange",
            tone === "bad" && "bg-danger",
            tone === "muted" && "bg-ink-faint",
          )}
        />
        <span
          className={cn(
            tone === "good" && "text-success",
            tone === "warn" && "text-orange-strong",
            tone === "bad" && "text-danger",
            tone === "muted" && "text-ink-faint",
          )}
        >
          {note}
        </span>
      </p>
    </>
  );
  return href ? (
    <Link
      href={href}
      className="card group block p-5 transition-colors hover:border-border-strong"
    >
      {body}
    </Link>
  ) : (
    <div className="card p-5">{body}</div>
  );
}

function Control({
  title,
  hint,
  r,
}: {
  title: string;
  hint: string;
  r?: Ratio;
}) {
  const v = r && r.total > 0 ? Math.round(pct(r.ok, r.total)) : null;
  const ok = v === 100;
  return (
    <li className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-2 py-3.5 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_56px]">
      <div className="min-w-0">
        <p className="text-[14px] text-ink">{title}</p>
        <p className="text-[12.5px] text-ink-faint">
          {hint}
          {r ? ` · ${r.ok} de ${r.total}` : ""}
        </p>
      </div>
      <span className="col-span-2 row-start-2 block h-1.5 overflow-hidden rounded-full bg-surface-3 sm:col-span-1 sm:row-start-auto">
        <span
          className={cn(
            "block h-full rounded-full",
            ok ? "bg-teal" : "bg-orange",
          )}
          style={{ width: `${Math.max(2, v ?? 0)}%` }}
        />
      </span>
      <span
        className={cn(
          "text-right font-medium text-[14px] tabular-nums",
          ok ? "text-ink" : "text-orange-strong",
        )}
      >
        {v == null ? "—" : `${v}%`}
      </span>
    </li>
  );
}

export async function ConformidadePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const n = sp.n === "5" || sp.n === "10" ? Number(sp.n) : null;
  const [history, incidents] = await Promise.all([
    evaluationHistory().catch(() => []),
    listIncidents().catch(() => []),
  ]);
  const runs = history
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))
    .slice(n ? -n : 0);
  const latest = runs.at(-1);
  const prev = runs.at(-2);
  const score = (e: (typeof runs)[number] | undefined) => {
    const t = e?.summary.sets.find((s) => s.name === "total");
    return t ? pct(t.pass.ok, t.pass.total) : 0;
  };
  const total = latest?.summary.sets.find((s) => s.name === "total");
  const holdout = latest?.summary.sets.find((s) => s.name === "holdout");
  const delta = latest && prev ? Math.round(score(latest) - score(prev)) : null;
  const open = incidents.filter((x) => x.status === "open").length;
  const cats = latest?.summary.categories ?? [];
  const catsOk = cats.filter((c) => c.pass.ok === c.pass.total).length;
  const geral = Math.round(score(latest));

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <PageHeader
        title="Conformidade"
        eyebrow={
          latest
            ? `Medida na prova de ${shortDay(latest.createdAt)} às ${timeBR(latest.createdAt)} · ${latest.promptVersion}`
            : undefined
        }
        action={<PeriodSelect value={n ? String(n) : "todas"} />}
      >
        Se a Lina segue as regras: a prontidão de cada controle na última prova,
        como isso evoluiu e o que o código garante.
      </PageHeader>

      {!latest ? (
        <p className="card mt-6 p-6 text-ink-soft">
          Nenhuma avaliação registrada ainda. Rode a prova para medir a
          conformidade.
        </p>
      ) : (
        <>
          <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Kpi
              label="Conformidade geral"
              value={`${geral}%`}
              note={
                delta == null
                  ? "primeira rodada"
                  : `${delta >= 0 ? "+" : "−"}${Math.abs(delta)} pp desde a rodada anterior`
              }
              tone={
                geral === 100
                  ? "good"
                  : delta != null && delta >= 0
                    ? "good"
                    : "warn"
              }
            />
            <Kpi
              label="Perguntas aprovadas"
              value={String(total?.pass.ok ?? 0)}
              unit={`de ${total?.pass.total ?? 0}`}
              note={
                total && total.pass.ok < total.pass.total
                  ? `${total.pass.total - total.pass.ok} para revisar`
                  : "todas aprovadas"
              }
              tone={total && total.pass.ok < total.pass.total ? "warn" : "good"}
              href="/avaliacoes"
            />
            <Kpi
              label="Controles em 100%"
              value={String(catsOk)}
              unit={`de ${cats.length}`}
              note={
                catsOk < cats.length
                  ? `${cats.length - catsOk} pedem atenção`
                  : "todos em dia"
              }
              tone={catsOk < cats.length ? "warn" : "good"}
            />
            <Kpi
              label="Incidentes abertos"
              value={String(open)}
              note={
                open > 0 ? "varreduras e tentativas de abuso" : "nada aberto"
              }
              tone={open > 0 ? "bad" : "good"}
              href="/equipe/seguranca"
            />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section
              className="card px-5 pt-4 pb-2"
              aria-labelledby="controles"
            >
              <div className="flex items-baseline justify-between">
                <h2 id="controles" className="font-medium text-[15px] text-ink">
                  Prontidão por controle
                </h2>
                <Link
                  href="/avaliacoes#caderno"
                  className="text-[13px] text-ink-soft hover:text-ink"
                >
                  Ver perguntas →
                </Link>
              </div>
              <p className="mt-3 text-[11px] text-ink-faint uppercase tracking-[0.12em]">
                Como ela responde
              </p>
              <ul className="divide-y divide-border">
                <Control
                  title="Achou o trecho certo"
                  hint="busca nos documentos"
                  r={total?.retrieval}
                />
                <Control
                  title="Agiu certo"
                  hint="responder, encaminhar ou recusar"
                  r={total?.action}
                />
                <Control
                  title="Citou o documento e o item"
                  hint="fonte conferível"
                  r={total?.citation}
                />
                {holdout ? (
                  <Control
                    title="Perguntas guardadas"
                    hint="nunca vistas no ajuste"
                    r={holdout.pass}
                  />
                ) : null}
              </ul>
              {cats.length > 0 ? (
                <>
                  <p className="mt-4 text-[11px] text-ink-faint uppercase tracking-[0.12em]">
                    Por tipo de pergunta
                  </p>
                  <ul className="divide-y divide-border">
                    {cats.map((c) => {
                      const meta = CATEGORY[c.name.normalize("NFC")];
                      return (
                        <Control
                          key={c.name}
                          title={meta?.label ?? c.name}
                          hint={meta?.hint ?? "aprovação"}
                          r={c.pass}
                        />
                      );
                    })}
                  </ul>
                </>
              ) : null}
            </section>

            <div className="flex flex-col gap-5">
              <section className="card p-5" aria-labelledby="evolucao">
                <div className="flex items-baseline justify-between">
                  <h2
                    id="evolucao"
                    className="font-medium text-[15px] text-ink"
                  >
                    Evolução da conformidade
                  </h2>
                  <span className="text-[12.5px] text-ink-faint">
                    {runs.length} rodadas
                  </span>
                </div>
                <div className="mt-3">
                  <LineChart
                    ariaLabel="Conformidade geral por rodada de avaliação"
                    labels={runs.map((e, i, all) =>
                      i > 0 &&
                      shortDay(all[i - 1].createdAt) === shortDay(e.createdAt)
                        ? timeBR(e.createdAt)
                        : shortDay(e.createdAt),
                    )}
                    series={[
                      {
                        key: "geral",
                        label: "Geral",
                        color: "var(--series-1)",
                        values: runs.map((e) => score(e)),
                        fill: true,
                      },
                    ]}
                    yTicks={[0, 50, 100]}
                    height={210}
                    legend={false}
                    endBadge
                  />
                </div>
              </section>

              <section className="card p-5" aria-labelledby="config">
                <h2 id="config" className="font-medium text-[15px] text-ink">
                  Configuração medida
                </h2>
                <dl className="mt-2 text-[13px]">
                  {[
                    ["Modelo que responde", latest.chatModel],
                    ["Modelo que busca", latest.embedModel],
                    ["Trechos lidos por pergunta", String(latest.topK)],
                    ["Versão da base", latest.corpusHash.slice(0, 12)],
                  ].map(([k, v]) => (
                    <div
                      key={k}
                      className="flex justify-between gap-4 border-border border-b py-2 last:border-b-0"
                    >
                      <dt className="shrink-0 text-ink-soft">{k}</dt>
                      <dd className="truncate text-ink">{v}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            </div>
          </div>

          <section className="mt-5" aria-labelledby="garantias">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 id="garantias" className="font-medium text-[15px] text-ink">
                Garantias no código
              </h2>
              <p className="text-[12.5px] text-ink-faint">
                Valem em toda resposta, não dependem do prompt
              </p>
            </div>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {GUARANTEES.map((g) => (
                <li key={g.title} className="card p-4">
                  <span className="grid size-9 place-items-center rounded-[10px] bg-teal-soft text-teal">
                    <Icon name={g.icon} size={18} />
                  </span>
                  <p className="mt-3 font-medium text-[14px] text-ink">
                    {g.title}
                  </p>
                  <p className="mt-1 text-[13px] text-ink-soft leading-relaxed">
                    {g.body}
                  </p>
                </li>
              ))}
            </ul>
            <p className="mt-4 max-w-[90ch] text-[12.5px] text-ink-faint leading-relaxed">
              Nenhuma defesa contra manipulação de IA é garantida. Os números
              acima mostram o comportamento observado nas perguntas da prova.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
