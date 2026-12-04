import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { type BarSeries, StackedBars } from "@/components/ui/stacked-bars";
import { cn } from "@/lib/cn";
import { dayMonth, modelName, niceMax, seconds, share } from "../lib/metrics";
import { getMetrics } from "../services/metrics.service";
import type { Metrics } from "../types";

// Ordem fixa das séries do design system; laranja = atenção (foi para a equipe)
const SERIES: BarSeries[] = [
  { key: "responder", label: "Respondidas", color: "var(--series-1)" },
  {
    key: "abster_e_encaminhar",
    label: "Encaminhadas",
    color: "var(--series-4)",
  },
  { key: "manter_fontes", label: "Recusadas", color: "var(--series-3)" },
];
const color = (key: string) => SERIES.find((s) => s.key === key)?.color;

const num = (n: number) => n.toLocaleString("pt-BR");

function Heading({ period }: { period?: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2 id="lina-semanas" className="font-medium text-[14px] text-ink">
        A Lina nas últimas 8 semanas
      </h2>
      {period ? (
        <p className="text-[12.5px] text-ink-faint tabular-nums">{period}</p>
      ) : null}
    </div>
  );
}

function Note({
  icon,
  title,
  children,
  role,
}: {
  icon: "chart" | "alert" | "checkCircle";
  title: string;
  children: ReactNode;
  role?: "alert";
}) {
  return (
    <div
      role={role}
      className="mt-3 flex gap-3.5 rounded-[12px] border border-border px-4 py-4 sm:px-5"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-surface-2 text-ink-soft">
        <Icon name={icon} size={17} />
      </span>
      <div className="min-w-0">
        <p className="font-medium text-[14px] text-ink">{title}</p>
        <div className="mt-0.5 text-[13.5px] text-ink-soft leading-relaxed">
          {children}
        </div>
      </div>
    </div>
  );
}

/** Um número da faixa: contagem e total sempre juntos, a porcentagem só como apoio. */
function Figure({
  label,
  dot,
  value,
  detail,
}: {
  label: string;
  dot?: string;
  value: string;
  detail: string;
}) {
  return (
    <div className="min-w-0 px-4 py-3.5 sm:px-5">
      <dt className="flex items-center gap-1.5 text-[12.5px] text-ink-soft">
        {dot ? (
          <span
            aria-hidden="true"
            className="size-2 shrink-0 rounded-[2px]"
            style={{ background: dot }}
          />
        ) : null}
        {label}
      </dt>
      <dd className="mt-1">
        <span className="serif text-[26px] text-ink tabular-nums leading-none">
          {value}
        </span>
        <span className="mt-1 block text-[12.5px] text-ink-faint tabular-nums">
          {detail}
        </span>
      </dd>
    </div>
  );
}

function Body({ m }: { m: Metrics }) {
  const t = m.totals;
  const period = `${dayMonth(m.from)} – ${dayMonth(m.to)}`;
  if (t.total === 0)
    return (
      <>
        <Heading period={period} />
        <Note
          icon="chart"
          title="Ninguém perguntou sobre as regras nestas 8 semanas"
        >
          {t.conversar
            ? "Só houve conversa social (oi, obrigado), que fica fora dessas contas. "
            : ""}
          Quando chegarem perguntas, você vê aqui quantas a Lina respondeu,
          quantas encaminhou à equipe e quanto ela demorou.{" "}
          <Link
            href="/chat"
            className="text-ink underline underline-offset-2 hover:text-teal"
          >
            Testar a Lina
          </Link>
        </Note>
      </>
    );

  const models = m.models.filter((x) => x.count > 0);
  const modelTotal = models.reduce((a, x) => a + x.count, 0);
  const columns = m.series.map((b) => ({
    label: dayMonth(b.start),
    title: `Semana de ${dayMonth(b.start)}`,
    values: {
      responder: b.responder,
      abster_e_encaminhar: b.abster_e_encaminhar,
      manter_fontes: b.manter_fontes,
    },
  }));
  const p50 = seconds(t.latency.p50);
  const p90 = seconds(t.latency.p90);

  return (
    <>
      <Heading period={period} />

      <dl className="mt-3 grid grid-cols-2 divide-border overflow-hidden rounded-[12px] border border-border bg-surface [&>*]:border-border max-sm:[&>*:nth-child(-n+2)]:border-b sm:grid-cols-4 sm:divide-x max-sm:[&>*:nth-child(odd)]:border-r">
        <Figure
          label="Respondidas"
          dot={color("responder")}
          value={num(t.responder)}
          detail={`de ${num(t.total)} · ${share(t.responder, t.total)}`}
        />
        <Figure
          label="Encaminhadas"
          dot={color("abster_e_encaminhar")}
          value={num(t.abster_e_encaminhar)}
          detail={`de ${num(t.total)} · ${share(t.abster_e_encaminhar, t.total)}`}
        />
        <Figure
          label="Recusadas"
          dot={color("manter_fontes")}
          value={num(t.manter_fontes)}
          detail={`de ${num(t.total)} · ${share(t.manter_fontes, t.total)}`}
        />
        <Figure
          label="Tempo de resposta"
          value={p50 ?? "—"}
          detail={p90 ? `mediana · 9 em 10 em até ${p90}` : "sem respostas"}
        />
      </dl>

      <div className="mt-3 rounded-[12px] border border-border bg-surface px-4 pt-4 pb-3 sm:px-5">
        <h3 className="font-medium text-[13.5px] text-ink">
          Perguntas por semana
        </h3>
        <StackedBars
          className="mt-2"
          columns={columns}
          series={SERIES}
          max={niceMax(Math.max(...m.series.map((b) => b.total), 0))}
          caption="Perguntas por semana: respondidas, encaminhadas e recusadas"
        />
        <p className="mt-3 border-border border-t pt-3 text-[12.5px] text-ink-faint leading-relaxed">
          {t.conversar === 1
            ? "1 conversa social (oi, obrigado) fica fora dessas contas."
            : t.conversar
              ? `${num(t.conversar)} conversas sociais (oi, obrigado) ficam fora dessas contas.`
              : "Conversa social (oi, obrigado) fica fora dessas contas."}
          {models.length ? (
            <>
              {" "}
              <span className="text-ink-soft">Modelo:</span>{" "}
              {models.slice(0, 3).map((x, i) => (
                <span key={x.model ?? "none"}>
                  {i ? " · " : ""}
                  <span
                    className="text-ink-soft"
                    translate={x.model ? "no" : undefined}
                  >
                    {modelName(x.model)}
                  </span>
                  {` ${share(x.count, modelTotal)}`}
                </span>
              ))}
            </>
          ) : null}
        </p>
      </div>

      <TopHandoffs items={m.topHandoffs} />
    </>
  );
}

function TopHandoffs({ items }: { items: Metrics["topHandoffs"] }) {
  const top = items[0]?.count ?? 0;
  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h3 className="font-medium text-[13.5px] text-ink">
          O que mais vai para a equipe
        </h3>
        <p className="text-[12.5px] text-ink-faint">
          Pergunta repetida é candidata ao FAQ
        </p>
      </div>
      {items.length === 0 ? (
        <Note
          icon="checkCircle"
          title="Nenhuma pergunta foi para a equipe nestas 8 semanas"
        >
          Quando a Lina encaminhar, as perguntas que se repetem aparecem aqui,
          da mais pedida para a menos.
        </Note>
      ) : (
        <ol className="mt-2 divide-y divide-border border-border border-y">
          {items.map((q) => (
            <li
              key={q.question}
              className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-2.5 sm:px-2"
            >
              <span className="min-w-0 text-[14px] text-ink">{q.question}</span>
              <span className="flex items-center gap-2.5">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-3 max-sm:hidden"
                >
                  <span
                    className="block h-full rounded-full bg-orange"
                    style={{ width: `${(q.count / top) * 100}%` }}
                  />
                </span>
                <span
                  className={cn(
                    "w-[4.5ch] text-right text-[13px] tabular-nums",
                    q.count > 1 ? "text-ink" : "text-ink-faint",
                  )}
                >
                  {`${num(q.count)}×`}
                  <span className="sr-only">
                    {q.count === 1 ? " vez" : " vezes"}
                  </span>
                </span>
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** Métricas das últimas 8 semanas. Falha aqui não derruba o resto do "Hoje": vira um aviso no lugar. */
export async function LinaMetrics() {
  await connection();
  const m = await getMetrics().catch(() => null);
  return (
    <section aria-labelledby="lina-semanas" className="mt-10">
      {m ? (
        <Body m={m} />
      ) : (
        <>
          <Heading />
          <Note
            role="alert"
            icon="alert"
            title="Não deu para carregar as métricas agora"
          >
            O resto da página segue atualizado. Em geral volta em alguns
            segundos.{" "}
            <a
              href="/equipe"
              className="text-ink underline underline-offset-2 hover:text-teal"
            >
              Recarregar
            </a>
          </Note>
        </>
      )}
    </section>
  );
}

const pulse = "animate-pulse rounded-[6px] bg-surface-3";

export function LinaMetricsSkeleton() {
  return (
    <section
      aria-busy="true"
      aria-label="Carregando métricas"
      className="mt-10"
    >
      <div className={`h-4 w-56 ${pulse}`} />
      <div className="mt-3 h-[86px] animate-pulse rounded-[12px] border border-border bg-surface-2/60" />
      <div className="mt-3 h-[262px] animate-pulse rounded-[12px] border border-border bg-surface-2/60" />
    </section>
  );
}
