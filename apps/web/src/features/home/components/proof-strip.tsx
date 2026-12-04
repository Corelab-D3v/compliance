import Link from "next/link";
import type { ReactNode } from "react";
import { CountUp } from "@/components/motion/count-up";
import { Icon } from "@/components/ui/icon";
import type { Evaluation } from "@/features/transparency/types";
import { dateBR } from "@/lib/format";

const COUNT_MS = 300;

/** Número que conta de 0 uma vez; o valor final, invisível, reserva a largura (sem pulo de layout). */
function Count({ value, decimals = 0 }: { value: number; decimals?: number }) {
  return (
    <span className="inline-grid [&>*]:col-start-1 [&>*]:row-start-1">
      <span className="invisible">
        {value.toLocaleString("pt-BR", {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals,
        })}
      </span>
      <CountUp value={value} decimals={decimals} duration={COUNT_MS} />
    </span>
  );
}

function Cell({ value, label }: { value: ReactNode; label: string }) {
  return (
    <div className="flex flex-col-reverse justify-end gap-1 bg-surface px-5 py-5 sm:px-6">
      <dt className="text-[13.5px] text-ink-soft leading-snug">{label}</dt>
      <dd className="font-semibold text-[30px] text-ink tabular-nums tracking-[-0.03em] sm:text-[34px]">
        {value}
      </dd>
    </div>
  );
}

const Ratio = ({ ok, total }: { ok: number; total: number }) => (
  <>
    <Count value={ok} />
    <span className="text-ink-faint">/{total}</span>
  </>
);

/** Faixa curta com os números reais da última avaliação. Sem avaliação, não aparece. */
export function ProofStrip({ evaluation }: { evaluation: Evaluation | null }) {
  const total = evaluation?.summary.sets.find((s) => s.name === "total");
  if (!evaluation || !total?.pass.total) return null;
  const median = evaluation.summary.latency?.medianMs;

  return (
    <section
      aria-labelledby="provas"
      className="mx-auto w-full max-w-[1180px] px-4 pt-16 sm:px-8 sm:pt-20"
    >
      {/* Sem reveal: o movimento aqui é a contagem, que não deve competir com o cartão surgindo */}
      <div className="overflow-hidden rounded-[16px] border border-border bg-surface">
        <h2 id="provas" className="sr-only">
          Números da última avaliação
        </h2>
        {/* Divisórias pelo gap; sem o tempo (3 células), a última ocupa a linha no celular */}
        <dl className="grid grid-cols-2 gap-px bg-border lg:grid-flow-col lg:auto-cols-fr lg:grid-cols-none [&>:last-child:nth-child(odd)]:col-span-2 lg:[&>:last-child:nth-child(odd)]:col-span-1">
          <Cell
            value={<Ratio {...total.pass} />}
            label="perguntas do gabarito acertadas"
          />
          <Cell
            value={<Ratio {...total.citation} />}
            label="citaram o trecho certo"
          />
          {median != null ? (
            <Cell
              value={
                <>
                  <Count value={median / 1000} decimals={1} />
                  <span className="ml-1 text-[0.6em] text-ink-faint">s</span>
                </>
              }
              label="tempo mediano de resposta"
            />
          ) : null}
          <Cell
            value={
              <Icon
                name="docs"
                size={30}
                strokeWidth={1.6}
                className="my-[3px] text-teal sm:my-[5px]"
              />
            }
            label="toda resposta com fonte"
          />
        </dl>
        <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 border-border border-t px-5 py-3 text-[13px] text-ink-faint sm:px-6">
          <span>
            Última avaliação, em{" "}
            <time dateTime={evaluation.createdAt}>
              {dateBR(evaluation.createdAt)}
            </time>
          </span>
          <Link
            href="/avaliacoes"
            className="inline-flex items-center gap-1 text-teal hover:underline pointer-coarse:min-h-11"
          >
            Ver como medimos <Icon name="arrowRight" size={14} />
          </Link>
        </p>
      </div>
    </section>
  );
}
