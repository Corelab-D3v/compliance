import { Suspense } from "react";
import { Icon } from "@/components/ui/icon";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { dateBR, pct, timeBR } from "@/lib/format";
import { secs } from "../lib/compare";
import {
  evaluationHistory,
  evaluationReport,
} from "../services/transparency.service";
import type { Ratio } from "../types";
import { CasesTable } from "./cases-table";
import { CalibrationCompare, CompareSkeleton, ModelsCompare } from "./compare";
import { HubBody, HubHeader, RunStrip, Section, totalOf } from "./hub";

const model = (m: string) => m.split("/").at(-1) ?? m;

function Dimension({ label, r }: { label: string; r?: Ratio }) {
  const v = r && r.total > 0 ? pct(r.ok, r.total) : null;
  const ok = v === 100;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-border border-t py-3">
      <span className="text-[14px] text-ink">{label}</span>
      <span
        className={cn(
          "font-medium text-[14px] tabular-nums",
          ok ? "text-success" : "text-orange-strong",
        )}
      >
        {v == null ? "—" : `${r?.ok} de ${r?.total}`}
      </span>
    </div>
  );
}

function Delta({ pp }: { pp: number | null }) {
  if (pp == null)
    return <span className="text-ink-faint">primeira rodada</span>;
  const same = Math.round(pp) === 0;
  return (
    <span
      className={cn(
        "tabular-nums",
        same ? "text-ink-faint" : pp > 0 ? "text-success" : "text-danger",
      )}
    >
      {same ? "igual" : `${pp > 0 ? "+" : "−"}${Math.abs(Math.round(pp))} pp`}
      <span className="text-ink-faint"> vs. rodada anterior</span>
    </span>
  );
}

export async function AvaliacoesPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const history = await evaluationHistory();
  const latest = history[0];
  const report = latest
    ? await evaluationReport(latest.id).catch(nullIfNotFound)
    : null;
  const runs = history.toSorted((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  const t = totalOf(latest);
  const score = t ? pct(t.pass.ok, t.pass.total) : 0;
  const prevT = totalOf(history[1]);
  const delta =
    t && prevT ? score - pct(prevT.pass.ok, prevT.pass.total) : null;
  const perfect = !!t && t.pass.ok === t.pass.total;
  const failed = report?.rows.filter((r) => !r.pass) ?? [];

  const index = [
    { id: "nota", label: "Última rodada" },
    { id: "historico", label: "Histórico" },
    { id: "calibracao", label: "Calibração do grafo" },
    { id: "modelos", label: "Comparar modelos" },
    { id: "erros", label: "Onde errou" },
    ...(report ? [{ id: "caderno", label: "Caderno de questões" }] : []),
    { id: "repetir", label: "Como repetir" },
  ];

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pb-20 sm:px-8">
      <HubHeader active="/avaliacoes" />

      {!latest ? (
        <p className="mx-auto mt-12 max-w-[560px] text-center text-ink-soft">
          Ainda não há rodadas registradas. Rode a avaliação para ver a nota
          aqui.
        </p>
      ) : (
        <HubBody index={index}>
          <Section
            id="nota"
            title="Última rodada"
            aside={`${dateBR(latest.createdAt)} às ${timeBR(latest.createdAt)} · ${latest.promptVersion}`}
          >
            <div className="grid gap-8 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
              <div>
                <p className="flex items-center gap-2 text-[13px]">
                  <span
                    className={cn(
                      "size-2 rounded-full",
                      perfect ? "bg-success" : "bg-orange",
                    )}
                  />
                  <span
                    className={perfect ? "text-success" : "text-orange-strong"}
                  >
                    {perfect ? "Aprovada" : "Em revisão"}
                  </span>
                </p>
                <p className="display mt-2 text-[76px] text-ink leading-none tabular-nums">
                  {Math.round(score)}%
                </p>
                <p className="mt-3 text-[14px]">
                  <Delta pp={delta} />
                </p>
                <p className="mt-1 text-[14px] text-ink-soft">
                  {t
                    ? `${t.pass.ok} de ${t.pass.total} perguntas aprovadas`
                    : ""}
                </p>
              </div>
              <div className="border-border border-b">
                <Dimension label="Achou o trecho certo" r={t?.retrieval} />
                <Dimension
                  label="Agiu certo: responder, encaminhar ou recusar"
                  r={t?.action}
                />
                <Dimension
                  label="Citou o documento e o item certos"
                  r={t?.citation}
                />
                {latest.summary.latency ? (
                  <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-4 border-border border-t py-3">
                    <span className="text-[14px] text-ink">
                      Tempo para responder
                      <span className="block text-[12.5px] text-ink-faint">
                        9 em cada 10 respostas saíram em até{" "}
                        {secs(latest.summary.latency.p90Ms)}
                      </span>
                    </span>
                    <span className="font-medium text-[14px] text-ink tabular-nums">
                      {secs(latest.summary.latency.medianMs)}
                      <span className="ml-1 font-normal text-[12px] text-ink-faint">
                        mediana
                      </span>
                    </span>
                  </div>
                ) : null}
                <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-border border-t py-3 text-[13px]">
                  <span className="text-ink-soft">Modelo que respondeu</span>
                  <span className="max-w-[260px] truncate text-ink-soft">
                    {model(latest.chatModel)}
                  </span>
                </div>
              </div>
            </div>
          </Section>

          <Section
            id="historico"
            title="Histórico das rodadas"
            aside={
              <span className="flex items-center gap-3">
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-success" /> 100%
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-orange" /> 85 a 99%
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2 rounded-[2px] bg-danger" /> abaixo
                </span>
              </span>
            }
          >
            <div className="divide-y divide-border rounded-[12px] border border-border px-5">
              <RunStrip
                label="Nota geral"
                hint="perguntas aprovadas"
                runs={runs}
                pick={(e) => totalOf(e)?.pass}
              />
              <RunStrip
                label="Achou o trecho certo"
                hint="busca nos documentos"
                runs={runs}
                pick={(e) => totalOf(e)?.retrieval}
              />
              <RunStrip
                label="Agiu certo"
                hint="responder, encaminhar ou recusar"
                runs={runs}
                pick={(e) => totalOf(e)?.action}
              />
              <RunStrip
                label="Citou certo"
                hint="documento e item"
                runs={runs}
                pick={(e) => totalOf(e)?.citation}
              />
            </div>
            <details className="group mt-3">
              <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-[13.5px] text-ink-soft hover:text-ink">
                <Icon
                  name="arrowRight"
                  size={14}
                  className="transition-transform group-open:rotate-90"
                />
                Ver as {history.length} rodadas em lista
              </summary>
              <ul className="mt-3 divide-y divide-border border-border border-y">
                {history.map((e, i) => {
                  const tt = totalOf(e);
                  const s = tt ? pct(tt.pass.ok, tt.pass.total) : null;
                  const pt = totalOf(history[i + 1]);
                  const d =
                    s != null && pt ? s - pct(pt.pass.ok, pt.pass.total) : null;
                  return (
                    <li
                      key={e.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium text-[14px] text-ink">
                          {e.promptVersion}
                        </span>
                        <span className="block text-[12.5px] text-ink-faint">
                          {dateBR(e.createdAt)} às {timeBR(e.createdAt)} ·{" "}
                          {model(e.chatModel)}
                          {e.summary.latency
                            ? ` · ${secs(e.summary.latency.medianMs)} por resposta`
                            : ""}
                        </span>
                      </span>
                      <span className="text-[13px] tabular-nums">
                        {d == null ? null : (
                          <span
                            className={cn(
                              Math.round(d) === 0
                                ? "text-ink-faint"
                                : d > 0
                                  ? "text-success"
                                  : "text-danger",
                            )}
                          >
                            {Math.round(d) === 0
                              ? "="
                              : `${d > 0 ? "+" : "−"}${Math.abs(Math.round(d))} pp`}
                          </span>
                        )}
                      </span>
                      <span className="w-[92px] text-right font-medium text-[14px] text-ink tabular-nums">
                        {s == null ? "—" : `${Math.round(s)}%`}
                        <span className="ml-1 font-normal text-[12px] text-ink-faint">
                          {tt ? `${tt.pass.ok}/${tt.pass.total}` : ""}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </details>
          </Section>

          <Section
            id="calibracao"
            title="Antes x depois da calibração do grafo"
          >
            <Suspense fallback={<CompareSkeleton />}>
              <CalibrationCompare />
            </Suspense>
          </Section>

          <Section id="modelos" title="Comparar modelos">
            <Suspense fallback={<CompareSkeleton />}>
              <ModelsCompare searchParams={searchParams} history={history} />
            </Suspense>
          </Section>

          <Section
            id="erros"
            title={
              failed.length ? `Onde errou · ${failed.length}` : "Onde errou"
            }
          >
            {failed.length ? (
              <ul className="divide-y divide-border border-border border-y">
                {failed.map((r) => (
                  <li key={r.id}>
                    <a
                      href={`#caso-${r.id}`}
                      className="group flex items-center gap-4 py-3"
                    >
                      <span className="w-10 shrink-0 font-medium text-[12.5px] text-ink-faint tabular-nums">
                        {r.id}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[14.5px] text-ink group-hover:underline">
                          {r.question}
                        </span>
                        <span className="mt-0.5 block text-[12.5px] text-orange-strong">
                          {[
                            r.retrieval === false && "não achou o trecho",
                            !r.actionOk && "agiu diferente do gabarito",
                            !r.citationOk && "citou errado",
                          ]
                            .filter(Boolean)
                            .join(" · ") || "reprovada"}
                        </span>
                      </span>
                      <Icon
                        name="arrowRight"
                        size={15}
                        className="shrink-0 text-ink-faint transition-transform group-hover:translate-x-0.5"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[14.5px] text-ink-soft">
                Todas as perguntas da prova saíram como o gabarito pede.
              </p>
            )}
          </Section>

          {report ? (
            <Section id="caderno" title="Caderno de questões">
              <p className="-mt-1 mb-5 text-[14.5px] text-ink-soft">
                Todas as perguntas da rodada {latest.promptVersion}. Abra uma
                para ver o que a Lina respondeu e refazer a pergunta no chat.
              </p>
              <CasesTable rows={report.rows} />
            </Section>
          ) : null}

          <Section id="repetir" title="Como repetir a avaliação">
            <ol className="grid gap-5 text-[14px] text-ink-soft md:grid-cols-3">
              {[
                <>
                  O gabarito está em{" "}
                  <code className="text-ink">
                    apps/assistant/eval/perguntas.json
                  </code>
                  , com a base de documentos fictícios.
                </>,
                <>
                  Com o assistente configurado, rode{" "}
                  <code className="rounded-[6px] bg-surface-2 px-1.5 py-0.5 text-ink">
                    npm run eval
                  </code>{" "}
                  na raiz do repositório.
                </>,
                <>
                  Com <code className="text-ink">API_URL</code> e{" "}
                  <code className="text-ink">INTERNAL_API_KEY</code> definidos,
                  a rodada é registrada e aparece nesta página.
                </>,
              ].map((step, i) => (
                <li key={String(i)} className="border-border border-t pt-3">
                  <span className="block text-[12px] text-ink-faint tabular-nums">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <p className="mt-1 leading-relaxed">{step}</p>
                </li>
              ))}
            </ol>
          </Section>
        </HubBody>
      )}
    </div>
  );
}
