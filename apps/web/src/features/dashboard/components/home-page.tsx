import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Bar, Ring, Sparkline } from "@/components/ui/charts";
import {
  AlertGlyph,
  BulbGlyph,
  ChartGlyph,
  ChatGlyph,
  CheckGlyph,
  ClockGlyph,
  DocGlyph,
  ShieldGlyph,
} from "@/components/ui/glyphs";
import { Icon } from "@/components/ui/icon";
import { Blobs, DocCheck, Sparks } from "@/components/ui/illustrations";
import { LineChart } from "@/components/ui/line-chart";
import { Pill, type PillTone } from "@/components/ui/pill";
import type { AnswerAction } from "@/features/assistant/types";
import { cn } from "@/lib/cn";
import { docKind, todayInSaoPaulo } from "@/lib/documents";
import { ago, dayKey, norm, pct, shortDay } from "@/lib/format";
import { vigenciaOf } from "@/lib/vigencia";
import { loadDashboard } from "../services/dashboard.service";
import { HomeLayout } from "./home-layout";

const ACAO: Record<AnswerAction, { tone: PillTone; label: string }> = {
  responder: { tone: "orange", label: "Com fontes" },
  abster_e_encaminhar: { tone: "blue", label: "Encaminhada" },
  manter_fontes: { tone: "purple", label: "Recusou instrução" },
};

function TopBar({ pending }: { pending: number }) {
  return (
    <div className="flex items-center gap-4">
      <form
        action="/documentos"
        className="flex h-12 min-w-0 flex-1 items-center gap-3 rounded-full border border-border bg-surface-2 px-5 sm:max-w-[680px]"
      >
        <Icon name="search" size={19} className="shrink-0 text-ink" />
        <label htmlFor="busca" className="sr-only">
          Buscar documentos
        </label>
        <input
          id="busca"
          name="q"
          placeholder="Buscar documentos, perguntas ou tópicos…"
          className="h-full min-w-0 flex-1 bg-transparent text-[14.5px] text-ink outline-none placeholder:text-ink-soft"
        />
      </form>
      <div className="ml-auto flex items-center gap-5">
        <Link
          href="/equipe/fila"
          aria-label={`Encaminhamentos pendentes: ${pending}`}
          className="relative grid size-10 place-items-center rounded-full text-ink hover:bg-surface-2"
        >
          <Icon name="bell" size={23} />
          {pending > 0 ? (
            <span className="absolute top-2 right-2.5 size-2 rounded-full bg-orange ring-2 ring-bg" />
          ) : null}
        </Link>
        <span
          className="grid size-11 place-items-center rounded-full bg-teal-strong text-[15px] text-on-accent dark:bg-teal"
          title="Visitante"
        >
          VC
        </span>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className="relative isolate h-[272px] overflow-hidden max-md:h-auto">
      <div
        className="pointer-events-none absolute inset-y-0 right-0 -z-10 hidden w-[60%] md:block"
        aria-hidden="true"
      >
        <Blobs className="absolute inset-0 size-full" />
        <Image
          src="/lina/pensando.webp"
          alt=""
          width={400}
          height={600}
          priority
          className="absolute top-[18px] left-[27%] h-[430px] w-auto max-w-none animate-rise"
        />
        <Sparks className="absolute top-2 left-[58%] scale-110" />
        <DocCheck className="absolute top-6 right-[4%] w-[128px] rotate-[8deg]" />
      </div>
      <div className="max-w-[440px] pt-8 pb-6 md:pt-10">
        <h1 className="serif font-semibold text-[clamp(44px,4.6vw,64px)] text-ink leading-[1]">
          Olá, tudo bem?
        </h1>
        <p className="mt-4 text-[clamp(18px,1.55vw,22px)] text-ink leading-snug">
          Vamos tirar suas dúvidas sobre as regras, sempre com a fonte de cada
          resposta?
        </p>
        <Link
          href="/chat"
          className="mt-7 inline-flex h-12 items-center gap-2.5 rounded-full bg-orange px-6 text-[16.5px] text-on-accent shadow-[0_10px_22px_-12px_var(--orange)] transition-[transform,background-color] duration-150 hover:bg-orange-strong active:scale-[0.97]"
        >
          Perguntar para a Lina <Icon name="arrowRight" size={18} />
        </Link>
      </div>
    </section>
  );
}

function StatCard({
  glyph,
  value,
  label,
  spark,
  delta,
  down,
}: {
  glyph: ReactNode;
  value: string;
  label: string;
  spark: number[];
  delta: string;
  down?: boolean;
}) {
  return (
    <div className="card flex flex-col px-4 pt-4 pb-2.5">
      <div className="flex items-center gap-2.5">
        {glyph}
        <span className="whitespace-nowrap font-semibold text-[25px] text-ink tabular-nums tracking-[-0.02em]">
          {value}
        </span>
        <Sparkline values={spark} className="ml-auto" />
      </div>
      <span className="mt-2 text-[12.5px] text-ink leading-snug">{label}</span>
      <span
        className={cn(
          "mt-1 self-end text-[11px] tabular-nums",
          down ? "text-orange" : "text-ink-faint",
        )}
      >
        {delta}
      </span>
    </div>
  );
}

const TILE: Record<string, string> = {
  blue: "bg-pill-blue text-file-doc",
  orange: "bg-pill-orange text-orange",
  purple: "bg-pill-purple text-file-pdf",
  green: "bg-pill-green text-file-md",
};

const arrow = (n: number) => (n > 0 ? `↑ +${n}` : n < 0 ? `↓ ${n}` : "→ 0");

/** Início: o painel da referência, com os números reais da API e a Lina conversando ao lado. */
export async function HomePage() {
  const d = await loadDashboard();
  const now = Date.now();
  const today = todayInSaoPaulo();

  // Últimos 7 dias, para as linhas de tendência
  const days = Array.from({ length: 7 }, (_, i) =>
    dayKey(new Date(now - (6 - i) * 86400000).toISOString()),
  );
  const perDay = days.map(() => 0);
  const latDay = days.map(() => [] as number[]);
  for (const it of d.interactions) {
    const i = days.indexOf(dayKey(it.createdAt));
    if (i >= 0) {
      perDay[i]++;
      latDay[i].push(it.latencyMs);
    }
  }
  const latAvg = latDay.map((l) =>
    l.length ? l.reduce((a, b) => a + b, 0) / l.length / 1000 : 0,
  );
  const allLat = d.interactions.map((i) => i.latencyMs);
  const avgLat = allLat.length
    ? allLat.reduce((a, b) => a + b, 0) / allLat.length / 1000
    : 0;

  const runs = d.history.map((e) => {
    const total = e.summary.sets.find((s) => s.name === "total");
    const cat = (name: string) => {
      const c = e.summary.categories.find((x) => norm(x.name) === name);
      return c ? pct(c.pass.ok, c.pass.total) : null;
    };
    return {
      label: shortDay(e.createdAt),
      geral: total ? pct(total.pass.ok, total.pass.total) : 0,
      respondivel: cat("respondível"),
      abstencao: cat("abstenção"),
      manipulacao: cat("manipulação"),
      prompt: e.promptVersion,
      ok: total ? `${total.pass.ok}/${total.pass.total}` : "—",
    };
  });
  const last = runs.at(-1);
  const prev = runs.at(-2);

  const activeDocs = d.docs.filter((x) => x.active);
  const docsWeek = activeDocs.filter(
    (x) => now - Date.parse(x.createdAt) < 7 * 86400000,
  ).length;
  const docsCum = days.map(
    (k) => activeDocs.filter((x) => dayKey(x.createdAt) <= k).length,
  );
  const openIncidents = d.incidents.filter((x) => x.status === "open");
  const pendencias = d.pending.length + openIncidents.length;
  const comFonte = d.stats?.total
    ? pct(d.stats.byAction.responder, d.stats.total)
    : 0;

  // Um item de cada tipo, como na referência: documento, pergunta, avaliação e o arquivo para baixar
  const newestDoc = activeDocs.toSorted((a, b) =>
    b.createdAt.localeCompare(a.createdAt),
  )[0];
  const lastQuestion = d.interactions[0];
  const lastEval = d.history.at(-1);
  const regulamento = activeDocs.find(
    (x) =>
      docKind(x.filename).clay === "regulamento" &&
      vigenciaOf(x, today) === "vigente",
  );
  type Atividade = {
    key: string;
    tile: string;
    glyph: ReactNode;
    title: string;
    sub: string;
    href: string;
    tail: ReactNode;
  };
  const atividades: Atividade[] = [];
  if (newestDoc) {
    const vig = vigenciaOf(newestDoc, today) === "vigente";
    atividades.push({
      key: newestDoc.id,
      tile: TILE.blue,
      glyph: <DocGlyph size={22} />,
      title: `${docKind(newestDoc.filename).label} v${newestDoc.version}`,
      sub: `Publicado na base · ${ago(newestDoc.createdAt, now)}`,
      href: `/documentos/${newestDoc.id}`,
      tail: (
        <Pill tone={vig ? "green" : "blue"}>{vig ? "Vigente" : "Futuro"}</Pill>
      ),
    });
  }
  if (lastQuestion) {
    atividades.push({
      key: lastQuestion.id,
      tile: TILE.orange,
      glyph: <ChatGlyph size={22} />,
      title: lastQuestion.question.replace(/\s*\(\d{6,}\)\s*$/, ""),
      sub: `Respondida · ${ago(lastQuestion.createdAt, now)}`,
      href: lastQuestion.conversationId
        ? `/chat?c=${lastQuestion.conversationId}`
        : `/chat?q=${encodeURIComponent(lastQuestion.question)}`,
      tail: (
        <Pill tone={ACAO[lastQuestion.action].tone}>
          {ACAO[lastQuestion.action].label}
        </Pill>
      ),
    });
  }
  if (lastEval && last) {
    atividades.push({
      key: lastEval.id,
      tile: TILE.purple,
      glyph: <ChartGlyph size={22} />,
      title: `Avaliação ${lastEval.promptVersion}`,
      sub: `Concluída · ${ago(lastEval.createdAt, now)}`,
      href: "/avaliacoes",
      tail: <Pill tone="green">{last.ok} acertos</Pill>,
    });
  }
  if (regulamento) {
    atividades.push({
      key: `dl-${regulamento.id}`,
      tile: TILE.green,
      glyph: <DocGlyph size={22} />,
      title: `Regulamento vigente v${regulamento.version}`,
      sub: `Arquivo original · ${regulamento.format.toUpperCase()}`,
      href: `/documentos/${regulamento.id}`,
      tail: (
        <a
          href={`/documentos/${regulamento.id}/original`}
          className="relative z-10 inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-2 px-3.5 text-[13px] text-ink transition-colors hover:bg-surface-3"
        >
          <Icon name="download" size={15} /> Baixar
        </a>
      ),
    });
  }

  return (
    <div className="mx-auto w-full max-w-[1560px] px-4 pt-6 pb-10 sm:px-7">
      <TopBar pending={d.pending.length} />

      <HomeLayout>
        <div className="min-w-0">
          <Hero />

          <section
            aria-label="Números"
            className="relative grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4"
          >
            <StatCard
              glyph={<ShieldGlyph className="text-teal" />}
              value={last ? `${Math.round(last.geral)}%` : "—"}
              label="Conformidade geral"
              spark={runs.map((r) => r.geral)}
              delta={
                last && prev
                  ? `${arrow(Math.round(last.geral - prev.geral))} pp`
                  : ""
              }
              down={!!(last && prev && last.geral < prev.geral)}
            />
            <StatCard
              glyph={<DocGlyph className="text-ink-soft" />}
              value={String(activeDocs.length)}
              label="Documentos na base"
              spark={docsCum}
              delta={`${arrow(docsWeek)} na semana`}
            />
            <StatCard
              glyph={<ChatGlyph className="text-teal" />}
              value={String(d.stats?.total ?? d.interactions.length)}
              label="Perguntas respondidas"
              spark={perDay}
              delta={`${arrow(perDay[6])} hoje`}
            />
            <StatCard
              glyph={<ClockGlyph className="text-ink-soft" />}
              value={`${avgLat.toFixed(1).replace(".", ",")} s`}
              label="Tempo médio de resposta"
              spark={latAvg.filter((v) => v > 0)}
              delta="últimas 100"
            />
          </section>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
            <section className="card px-6 pt-6 pb-3">
              <div className="flex items-center justify-between">
                <h2 className="serif text-[23px] text-ink">
                  Atividades recentes
                </h2>
                <Link
                  href="/conformidade"
                  className="inline-flex items-center gap-1 text-[13.5px] text-teal-strong hover:underline dark:text-teal"
                >
                  Ver todas <Icon name="arrowRight" size={15} />
                </Link>
              </div>
              <ul className="mt-3 divide-y divide-border border-border border-t">
                {atividades.map((a) => (
                  <li
                    key={a.key}
                    className="relative flex items-center gap-3.5 py-3"
                  >
                    <span
                      className={cn(
                        "grid size-11 shrink-0 place-items-center rounded-[11px]",
                        a.tile,
                      )}
                    >
                      {a.glyph}
                    </span>
                    <span className="min-w-0 flex-1">
                      <Link
                        href={a.href}
                        className="block truncate text-[15px] text-ink after:absolute after:inset-0 hover:underline"
                      >
                        {a.title}
                      </Link>
                      <span className="block truncate text-[12.5px] text-ink-soft">
                        {a.sub}
                      </span>
                    </span>
                    {a.tail}
                  </li>
                ))}
              </ul>
            </section>

            <section className="card p-6">
              <h2 className="serif text-[23px] text-ink">
                Status das respostas
              </h2>
              <div className="mt-5 flex flex-wrap items-center gap-5">
                <Ring
                  value={comFonte}
                  size={132}
                  stroke={12}
                  label={`${Math.round(comFonte)}% das perguntas respondidas com fonte`}
                />
                <ul className="min-w-[200px] flex-1 space-y-4 whitespace-nowrap rounded-[16px] bg-surface px-4 py-5 text-[14px] text-ink shadow-[var(--shadow-card)]">
                  <li className="flex items-center gap-3">
                    <CheckGlyph className="text-teal" />
                    {activeDocs.length} documentos ativos
                  </li>
                  <li className="flex items-center gap-3">
                    <CheckGlyph className="text-teal" />
                    {d.history.length} avaliações concluídas
                  </li>
                  <li className="flex items-center gap-3">
                    <AlertGlyph className="text-orange" />
                    {pendencias} pendências críticas
                  </li>
                </ul>
              </div>
              <div className="mt-5 flex gap-3 rounded-[16px] bg-callout px-5 py-4">
                <BulbGlyph size={28} className="shrink-0 text-ink-soft" />
                <div className="text-[14px] text-ink">
                  {pendencias > 0 ? (
                    <p>
                      Você tem {pendencias} pendências críticas para revisar:{" "}
                      {d.pending.length}{" "}
                      {d.pending.length === 1
                        ? "pergunta aguarda"
                        : "perguntas aguardam"}{" "}
                      a equipe.
                    </p>
                  ) : (
                    <p>Nenhuma pendência. Tudo em dia.</p>
                  )}
                  <Link
                    href={
                      d.pending.length ? "/equipe/fila" : "/equipe/seguranca"
                    }
                    className="mt-1.5 inline-flex items-center gap-1 text-ink hover:underline"
                  >
                    Ver detalhes <Icon name="arrowRight" size={15} />
                  </Link>
                </div>
              </div>
            </section>
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <section className="card p-6">
              <div className="flex items-center justify-between gap-3">
                <h2 className="serif text-[23px] text-ink">
                  Conformidade em números
                </h2>
                <Link
                  href="/avaliacoes"
                  className="inline-flex items-center gap-1 text-[13.5px] text-teal-strong hover:underline dark:text-teal"
                >
                  Ver relatório completo <Icon name="arrowRight" size={15} />
                </Link>
              </div>
              <div className="mt-3">
                <LineChart
                  ariaLabel="Acertos na avaliação por rodada"
                  labels={runs.map((r) => r.label)}
                  height={200}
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
                      fill: true,
                    },
                    {
                      key: "abs",
                      label: "Sem regra",
                      color: "var(--series-3)",
                      values: runs.map((r) => r.abstencao),
                    },
                  ]}
                />
              </div>
            </section>
            <section className="card p-6">
              <h2 className="font-semibold text-[17px] text-ink">
                Principais áreas
              </h2>
              <div className="mt-4 space-y-4">
                <Bar
                  label="Perguntas com regra"
                  value={last?.respondivel ?? 0}
                />
                <Bar label="Perguntas sem regra" value={last?.abstencao ?? 0} />
                <Bar
                  label="Tentativas de manipulação"
                  value={last?.manipulacao ?? 0}
                />
              </div>
              <p className="mt-4 text-[12px] text-ink-soft">
                Acertos na última avaliação{last ? ` (${last.prompt})` : ""}.
              </p>
            </section>
          </div>
        </div>
      </HomeLayout>
    </div>
  );
}
