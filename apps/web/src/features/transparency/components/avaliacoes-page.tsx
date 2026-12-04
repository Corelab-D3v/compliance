import { Suspense } from "react";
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
import { CompareSkeleton, ModelsCompare } from "./compare";
import { HubBody, HubHeader, Section, totalOf } from "./hub";
import { ModelTimeline } from "./model-timeline";

const model = (m: string) => m.split("/").at(-1) ?? m;

function Check({ label, hint, r }: { label: string; hint: string; r?: Ratio }) {
  const v = r && r.total > 0 ? pct(r.ok, r.total) : null;
  const ok = v === 100;
  return (
    <div className="rounded-[12px] border border-border px-4 py-3.5">
      <p className="text-[13px] text-ink-soft">{label}</p>
      <p
        className={cn(
          "mt-1 font-semibold text-[22px] tabular-nums",
          ok ? "text-success" : "text-ink",
        )}
      >
        {v == null ? "—" : `${r?.ok} de ${r?.total}`}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-3">
        <div
          className={cn("h-full rounded-full", ok ? "bg-success" : "bg-teal")}
          style={{ width: `${v ?? 0}%` }}
        />
      </div>
      <p className="mt-2 text-[12.5px] text-ink-faint">{hint}</p>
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
    { id: "modelos", label: "Comparar modelos" },
    { id: "erros", label: "Onde errou" },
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
            aside={`${dateBR(latest.createdAt)} às ${timeBR(latest.createdAt)}`}
          >
            <div className="grid gap-6 md:grid-cols-[240px_minmax(0,1fr)]">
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
                <p className="mt-3 text-[14px] text-ink-soft">
                  {t
                    ? `${t.pass.ok} de ${t.pass.total} perguntas aprovadas`
                    : ""}
                </p>
                <p className="mt-1 text-[13.5px]">
                  <Delta pp={delta} />
                </p>
                <p className="mt-4 text-[12.5px] text-ink-faint leading-relaxed">
                  {model(latest.chatModel)}
                  {latest.summary.latency
                    ? ` · ${secs(latest.summary.latency.medianMs)} por resposta`
                    : ""}
                </p>
              </div>
              <div className="grid content-start gap-3 sm:grid-cols-3">
                <Check
                  label="Achou o trecho"
                  hint="A busca trouxe o item que o gabarito pede"
                  r={t?.retrieval}
                />
                <Check
                  label="Agiu certo"
                  hint="Respondeu, encaminhou ou recusou como devia"
                  r={t?.action}
                />
                <Check
                  label="Citou certo"
                  hint="Documento e item da citação batem"
                  r={t?.citation}
                />
              </div>
            </div>
          </Section>

          <Section id="modelos" title="Comparar modelos">
            <ModelTimeline runs={runs} />
            <div className="mt-8">
              <h3 className="mb-3 font-medium text-[15px] text-ink">
                Lado a lado, na mesma prova
              </h3>
              <Suspense fallback={<CompareSkeleton />}>
                <ModelsCompare searchParams={searchParams} />
              </Suspense>
            </div>
          </Section>

          <Section
            id="erros"
            title={
              failed.length ? `Onde errou · ${failed.length}` : "Onde errou"
            }
          >
            {failed.length ? (
              <>
                <p className="-mt-1 mb-1 text-[14.5px] text-ink-soft">
                  Abra uma pergunta para ver o que a Lina respondeu, o que o
                  gabarito esperava e refazer no chat.
                </p>
                <CasesTable rows={failed} filters={false} />
              </>
            ) : (
              <p className="text-[14.5px] text-ink-soft">
                Todas as perguntas da prova saíram como o gabarito pede.
              </p>
            )}
          </Section>
        </HubBody>
      )}
    </div>
  );
}
