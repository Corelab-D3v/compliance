import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { outlineButton, PageHeader } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { dateBR, pct, timeBR } from "@/lib/format";
import {
  evaluationHistory,
  evaluationReport,
} from "../services/transparency.service";
import type { Ratio } from "../types";
import { CasesTable } from "./cases-table";

const model = (m: string) => m.split("/").at(-1) ?? m;

function Bar({ value, tone = "bg-teal" }: { value: number; tone?: string }) {
  return (
    <span className="block h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
      <span
        className={cn("block h-full rounded-full", tone)}
        style={{ width: `${Math.max(2, Math.min(100, value))}%` }}
      />
    </span>
  );
}

function Dimension({ label, r }: { label: string; r?: Ratio }) {
  const v = r && r.total > 0 ? pct(r.ok, r.total) : null;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="text-ink-soft">{label}</span>
        <span className="text-ink tabular-nums">
          {v == null ? "—" : `${r?.ok}/${r?.total}`}
        </span>
      </div>
      <div className="mt-1.5">
        <Bar value={v ?? 0} tone={v === 100 ? "bg-teal" : "bg-orange"} />
      </div>
    </div>
  );
}

function Delta({ pp }: { pp: number | null }) {
  if (pp == null) return <span className="text-ink-faint">—</span>;
  const up = pp > 0;
  const same = Math.round(pp) === 0;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 tabular-nums",
        same ? "text-ink-faint" : up ? "text-success" : "text-danger",
      )}
    >
      {same ? "=" : `${up ? "+" : "−"}${Math.abs(Math.round(pp))} pp`}
    </span>
  );
}

export async function AvaliacoesPage() {
  const history = await evaluationHistory();
  const latest = history[0];
  const report = latest
    ? await evaluationReport(latest.id).catch(nullIfNotFound)
    : null;

  const rows = history.map((e) => {
    const t = e.summary.sets.find((s) => s.name === "total");
    const score = t ? pct(t.pass.ok, t.pass.total) : 0;
    return { e, t, score, perfect: !!t && t.pass.ok === t.pass.total };
  });
  const withDelta = rows.map((r, i) => ({
    ...r,
    delta: rows[i + 1] ? r.score - rows[i + 1].score : null,
  }));
  const head = withDelta[0];
  const failed = report?.rows.filter((r) => !r.pass) ?? [];

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <PageHeader
        title="Avaliações"
        eyebrow={
          head
            ? `Última rodada em ${dateBR(head.e.createdAt)} às ${timeBR(head.e.createdAt)} · ${head.e.promptVersion}`
            : undefined
        }
        action={
          <>
            <Link href="/conformidade" className={outlineButton}>
              <Icon name="trend" size={16} /> Ver evolução
            </Link>
            <a href="#caderno" className={outlineButton}>
              <Icon name="docs" size={16} /> Caderno de questões
            </a>
          </>
        }
      >
        Toda mudança no jeito da Lina responder passa por uma prova com
        gabarito: perguntas com resposta, sem resposta e tentativas de
        manipulação.
      </PageHeader>

      {head ? (
        <section
          aria-label="Última rodada"
          className="card mt-6 grid overflow-hidden lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]"
        >
          <div className="p-6 lg:border-border lg:border-r">
            <div className="flex items-center gap-2">
              <span className="text-[13px] text-ink-soft">
                Nota da última rodada
              </span>
              <Pill
                tone={head.perfect ? "green" : "orange"}
                className="h-6 px-2.5 text-[12px]"
              >
                {head.perfect ? "Aprovada" : "Em revisão"}
              </Pill>
            </div>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="serif text-[56px] text-ink leading-none tabular-nums">
                {Math.round(head.score)}%
              </span>
              <span className="text-[14px]">
                <Delta pp={head.delta} />
                <span className="text-ink-faint"> vs. rodada anterior</span>
              </span>
            </div>
            <p className="mt-1.5 text-[14px] text-ink-soft">
              {head.t
                ? `${head.t.pass.ok} de ${head.t.pass.total} perguntas aprovadas`
                : ""}
              {" · "}
              {model(head.e.chatModel)}
            </p>
            <div className="mt-6 space-y-4">
              <Dimension label="Achou o trecho certo" r={head.t?.retrieval} />
              <Dimension
                label="Agiu certo (responder, encaminhar ou recusar)"
                r={head.t?.action}
              />
              <Dimension
                label="Citou o documento e o item certos"
                r={head.t?.citation}
              />
            </div>
          </div>

          <div className="border-border border-t p-6 lg:border-t-0">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-medium text-[15px] text-ink">
                {failed.length > 0
                  ? `Onde errou · ${failed.length}`
                  : "Nenhum erro nesta rodada"}
              </h2>
              {failed.length > 0 ? (
                <a
                  href="#caderno"
                  className="text-[13px] text-ink-soft hover:text-ink"
                >
                  Ver no caderno →
                </a>
              ) : null}
            </div>
            {failed.length > 0 ? (
              <ul className="mt-3 divide-y divide-border">
                {failed.slice(0, 5).map((r) => (
                  <li key={r.id}>
                    <a
                      href={`#caso-${r.id}`}
                      className="group flex items-center gap-3 py-2.5"
                    >
                      <span className="w-9 shrink-0 font-medium text-[12.5px] text-ink-faint tabular-nums">
                        {r.id}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[14px] text-ink group-hover:underline">
                          {r.question}
                        </span>
                        <span className="block text-[12px] text-ink-faint">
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
                        className="text-ink-faint transition-transform group-hover:translate-x-0.5"
                      />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-2 text-[14px] text-ink-soft">
                Todas as perguntas da prova saíram como o gabarito pede.
              </p>
            )}
          </div>
        </section>
      ) : (
        <p className="card mt-6 p-6 text-ink-soft">
          Ainda não há rodadas registradas. Rode a avaliação para ver a nota
          aqui.
        </p>
      )}

      {rows.length > 0 ? (
        <section
          className="card mt-5 overflow-hidden"
          aria-labelledby="rodadas"
        >
          <div className="flex items-center justify-between px-5 pt-4 pb-3">
            <h2 id="rodadas" className="font-medium text-[15px] text-ink">
              Rodadas
            </h2>
            <span className="text-[12.5px] text-ink-faint">
              {rows.length} no total · {rows.filter((r) => r.perfect).length}{" "}
              com nota máxima
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left">
              <thead>
                <tr className="text-[12px] text-ink-faint">
                  <th className="py-2 pr-3 pl-5 font-normal">Rodada</th>
                  <th className="px-3 font-normal">Modelo</th>
                  <th className="w-[30%] px-3 font-normal">Acerto</th>
                  <th className="px-3 font-normal">Variação</th>
                  <th className="pr-5 pl-3 text-right font-normal">Situação</th>
                </tr>
              </thead>
              <tbody>
                {withDelta.map(({ e, t, score, perfect, delta }) => (
                  <tr key={e.id} className="border-border border-t">
                    <td className="py-3 pr-3 pl-5">
                      <p className="font-medium text-[14px] text-ink">
                        {e.promptVersion}
                      </p>
                      <p className="text-[12px] text-ink-faint tabular-nums">
                        {dateBR(e.createdAt)} às {timeBR(e.createdAt)}
                      </p>
                    </td>
                    <td className="px-3 text-[13px] text-ink-soft">
                      <span className="block max-w-[220px] truncate">
                        {model(e.chatModel)}
                      </span>
                      <span className="text-[12px] text-ink-faint">
                        {e.topK} trechos por pergunta
                      </span>
                    </td>
                    <td className="px-3">
                      <div className="flex items-center gap-3">
                        <Bar value={score} tone="bg-teal" />
                        <span className="w-[86px] shrink-0 text-right text-[13px] text-ink tabular-nums">
                          {Math.round(score)}%{" "}
                          <span className="text-ink-faint">
                            {t ? `${t.pass.ok}/${t.pass.total}` : ""}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td className="px-3 text-[13px]">
                      <Delta pp={delta} />
                    </td>
                    <td className="pr-5 pl-3 text-right">
                      <Pill
                        tone={perfect ? "green" : "gray"}
                        className="h-6 px-2.5 text-[12px]"
                      >
                        {perfect ? "Aprovada" : "Em revisão"}
                      </Pill>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {report ? (
        <section id="caderno" className="mt-10 scroll-mt-20">
          <h2 className="serif text-[24px]">Caderno de questões</h2>
          <p className="mt-1 text-[14px] text-ink-soft">
            Todas as perguntas da rodada {latest?.promptVersion}. Abra uma para
            ver o que a Lina respondeu e refazer a pergunta no chat.
          </p>
          <div className="mt-5">
            <CasesTable rows={report.rows} />
          </div>
        </section>
      ) : null}

      <section
        aria-labelledby="repetir"
        className="mt-8 rounded-[18px] bg-callout p-6"
      >
        <h2 id="repetir" className="font-medium text-[15px] text-ink">
          Como repetir a avaliação
        </h2>
        <ol className="mt-4 grid gap-4 text-[13.5px] text-ink-soft md:grid-cols-3">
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
              <code className="rounded-[6px] bg-surface px-1.5 py-0.5 text-ink">
                npm run eval
              </code>{" "}
              na raiz do repositório.
            </>,
            <>
              Com <code className="text-ink">API_URL</code> e{" "}
              <code className="text-ink">INTERNAL_API_KEY</code> definidos, a
              rodada é registrada e aparece nesta página.
            </>,
          ].map((step, i) => (
            <li key={String(i)} className="flex gap-3">
              <span className="grid size-6 shrink-0 place-items-center rounded-full bg-surface font-medium text-[12px] text-ink tabular-nums">
                {i + 1}
              </span>
              <p className="leading-relaxed">{step}</p>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
