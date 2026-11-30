import Link from "next/link";
import { Bar, Ring } from "@/components/ui/charts";
import { Icon } from "@/components/ui/icon";
import { LineChart } from "@/components/ui/line-chart";
import { outlineButton, PageHeader } from "@/components/ui/page-header";
import { listIncidents } from "@/features/security/services/incidents.service";
import { cn } from "@/lib/cn";
import { pct, shortDay } from "@/lib/format";
import { evaluationHistory } from "../services/transparency.service";
import { PeriodSelect } from "./period-select";

/** Conformidade: a nota da última prova, por área medida, e como ela evoluiu. */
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

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-14 sm:px-10 lg:pt-10">
      <PageHeader
        title="Conformidade"
        action={<PeriodSelect value={n ? String(n) : "todas"} />}
      >
        Acompanhe se a Lina segue as regras: a nota da última prova, por área, e
        os riscos que pedem atenção.
      </PageHeader>

      {!latest ? (
        <p className="mt-8 text-ink-soft">
          Nenhuma avaliação registrada ainda.
        </p>
      ) : (
        <>
          <section className="card mt-7 grid gap-8 p-6 md:grid-cols-[260px_minmax(0,1fr)] md:p-8">
            <div className="flex flex-col items-center text-center">
              <Ring
                value={score(latest)}
                size={200}
                stroke={16}
                label={`Conformidade geral de ${Math.round(score(latest))}%`}
              />
              <p className="mt-4 font-semibold text-[16px]">
                Conformidade geral
              </p>
              {delta !== null ? (
                <p
                  className={cn(
                    "mt-1 text-[14px]",
                    delta >= 0 ? "text-success" : "text-danger",
                  )}
                >
                  {delta >= 0 ? "↑" : "↓"} {delta >= 0 ? "+" : ""}
                  {delta} pp desde a rodada anterior
                </p>
              ) : null}
              <p className="mt-1 text-[12.5px] text-ink-soft">
                {total
                  ? `${total.pass.ok} de ${total.pass.total} perguntas`
                  : ""}{" "}
                · {latest.promptVersion}
              </p>
            </div>
            <div>
              <p className="font-semibold text-[14px]">Por área</p>
              <div className="mt-4 space-y-5">
                {total ? (
                  <>
                    <Bar
                      big
                      label="Achou o trecho certo"
                      value={pct(total.retrieval.ok, total.retrieval.total)}
                    />
                    <Bar
                      big
                      label="Agiu certo (responder, encaminhar ou recusar)"
                      value={pct(total.action.ok, total.action.total)}
                    />
                    <Bar
                      big
                      label="Citou o documento e o item certos"
                      value={pct(total.citation.ok, total.citation.total)}
                    />
                  </>
                ) : null}
                {holdout ? (
                  <Bar
                    big
                    label="Perguntas guardadas, nunca vistas"
                    value={pct(holdout.pass.ok, holdout.pass.total)}
                  />
                ) : null}
              </div>
            </div>
          </section>

          <div className="mt-6 grid gap-6 lg:grid-cols-[300px_minmax(0,1fr)]">
            <section className="card p-5">
              <p className="font-semibold text-[14px]">Riscos identificados</p>
              <div className="mt-4 flex items-center gap-3">
                <span className="grid size-12 place-items-center rounded-full bg-pill-orange text-pill-orange-ink">
                  <Icon name="alert" size={24} />
                </span>
                <div>
                  <p className="font-semibold text-[26px] leading-none tabular-nums">
                    {open}
                  </p>
                  <p className="mt-1 text-[12.5px] text-ink-soft">
                    {open === 1 ? "Incidente aberto" : "Incidentes abertos"}
                  </p>
                </div>
              </div>
              <p className="mt-4 text-[13px] text-ink-soft">
                Varreduras, chaves erradas e tentativas de manipular a Lina,
                detectadas pela API.
              </p>
              <Link
                href="/equipe/seguranca"
                className={cn(outlineButton, "mt-4 w-full justify-center")}
              >
                Ver detalhes <Icon name="arrowRight" size={15} />
              </Link>
            </section>
            <section className="card p-5">
              <p className="font-semibold text-[14px]">
                Evolução da conformidade
              </p>
              <div className="mt-2">
                <LineChart
                  ariaLabel="Conformidade geral por rodada de avaliação"
                  labels={runs.map((e) => shortDay(e.createdAt))}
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
                  height={200}
                  legend={false}
                  endBadge
                />
              </div>
            </section>
          </div>

          <section className="card mt-6 p-5">
            <p className="font-semibold text-[14px]">Configuração e limites</p>
            <dl className="mt-3 grid gap-x-8 text-[13px] sm:grid-cols-2">
              {[
                ["Modelo que responde", latest.chatModel],
                ["Modelo que busca", latest.embedModel],
                ["Trechos lidos por pergunta", String(latest.topK)],
                ["Versão da base", latest.corpusHash.slice(0, 12)],
              ].map(([k, v]) => (
                <div
                  key={k}
                  className="flex justify-between gap-3 border-border border-b py-2"
                >
                  <dt className="text-ink-soft">{k}</dt>
                  <dd className="truncate">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-[13px] text-ink-soft leading-relaxed">
              Nenhuma defesa contra manipulação de IA é garantida. Estes números
              mostram o comportamento observado nas perguntas da prova. As
              garantias de citação e de encaminhamento ficam no código, não no
              prompt: sem fonte válida, a resposta não sai.
            </p>
          </section>
        </>
      )}
    </div>
  );
}
