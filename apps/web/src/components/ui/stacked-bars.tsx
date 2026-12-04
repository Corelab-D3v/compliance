import type { CSSProperties } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type BarSeries = {
  key: string;
  label: string;
  /** Variável CSS da série (`var(--series-1)`), na ordem fixa do design system. */
  color: string;
};

export type BarColumn = {
  /** Rótulo curto do eixo ("02/11"). */
  label: string;
  /** Título da dica e da linha da tabela ("Semana de 02/11"). */
  title: string;
  values: Record<string, number>;
};

const fmt = (n: number) => n.toLocaleString("pt-BR");

/**
 * Barras empilhadas em CSS (sem JS no cliente): uma coluna por período, dica ao passar o mouse,
 * legenda com o nome de cada série e a mesma informação em tabela para quem não vê a cor.
 */
export function StackedBars({
  columns,
  series,
  max,
  caption,
  height = 168,
  className,
}: {
  columns: BarColumn[];
  series: BarSeries[];
  /** Topo do eixo (já arredondado por quem chama). */
  max: number;
  /** Descrição curta do gráfico, para leitor de tela e para o resumo da tabela. */
  caption: string;
  height?: number;
  className?: string;
}) {
  // Meio do eixo só quando é número inteiro (com pouco volume, "0,5 pergunta" não existe)
  const ticks = Number.isInteger(max / 2) ? [max, max / 2, 0] : [max, 0];
  return (
    <figure className={cn("min-w-0", className)}>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px] text-ink-soft">
        {series.map((s) => (
          <li key={s.key} className="flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="size-2.5 rounded-[3px]"
              style={{ background: s.color }}
            />
            {s.label}
          </li>
        ))}
      </ul>

      <div
        aria-hidden="true"
        className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-2"
      >
        <div
          className="flex flex-col justify-between text-right text-[11px] text-ink-faint tabular-nums leading-none"
          style={{ height }}
        >
          {ticks.map((t) => (
            <span key={t} className="-translate-y-px">
              {fmt(t)}
            </span>
          ))}
        </div>
        {/* data-reveal="grow": as colunas crescem da base quando o gráfico entra na tela */}
        <div data-reveal="grow" className="relative" style={{ height }}>
          {ticks.map((t) => (
            <span
              key={t}
              className={cn(
                "absolute inset-x-0 border-t",
                t === 0
                  ? "border-border-strong"
                  : "border-border border-dashed",
              )}
              style={{ bottom: `${(t / max) * 100}%` }}
            />
          ))}
          <div
            className="absolute inset-0 grid gap-[6px] sm:gap-3"
            style={{
              gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
            }}
          >
            {columns.map((c, i) => {
              const filled = series.filter((s) => (c.values[s.key] ?? 0) > 0);
              const top = filled.at(-1)?.key;
              const right = i >= columns.length / 2;
              return (
                <div
                  key={c.label}
                  className="group relative flex h-full flex-col-reverse items-center"
                >
                  {/* Faixa de toque maior que a barra */}
                  <span className="absolute inset-y-0 -inset-x-1 rounded-[6px] transition-colors duration-150 group-hover:bg-surface-2/70" />
                  <div
                    className="bar-grow relative flex h-full w-full max-w-[44px] flex-col-reverse gap-[2px]"
                    style={{ "--i": i } as CSSProperties}
                  >
                    {filled.map((s) => (
                      <span
                        key={s.key}
                        className={cn(
                          "block w-full",
                          s.key === top && "rounded-t-[4px]",
                        )}
                        style={{
                          height: `calc(${((c.values[s.key] ?? 0) / max) * 100}% - 2px)`,
                          minHeight: 2,
                          background: s.color,
                        }}
                      />
                    ))}
                  </div>
                  <div
                    className={cn(
                      "pointer-events-none absolute bottom-[calc(100%+6px)] z-10 hidden w-max min-w-[150px] rounded-[10px] border border-border bg-surface px-3 py-2 text-[12px] shadow-[0_6px_20px_-8px_rgb(0_0_0/0.25)] group-hover:block",
                      right ? "right-0" : "left-0",
                    )}
                  >
                    <p className="font-medium text-ink">{c.title}</p>
                    <dl className="mt-1 space-y-0.5">
                      {series.map((s) => (
                        <div
                          key={s.key}
                          className="flex items-center justify-between gap-4"
                        >
                          <dt className="flex items-center gap-1.5 text-ink-soft">
                            <span
                              className="size-2 rounded-[2px]"
                              style={{ background: s.color }}
                            />
                            {s.label}
                          </dt>
                          <dd className="text-ink tabular-nums">
                            {fmt(c.values[s.key] ?? 0)}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
        <span />
        <div
          className="mt-1.5 grid gap-[6px] text-center text-[11px] text-ink-faint tabular-nums sm:gap-3"
          style={{
            gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))`,
          }}
        >
          {columns.map((c) => (
            // Rótulo pode passar da coluna estreita (celular): centralizado sobre ela, sem cortar
            <span key={c.label} className="flex justify-center">
              <span className="whitespace-nowrap max-sm:text-[10px]">
                {c.label}
              </span>
            </span>
          ))}
        </div>
      </div>

      <details className="group mt-3 text-[12.5px]">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 rounded-[6px] text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2 [&::-webkit-details-marker]:hidden">
          Ver em tabela
          <span className="sr-only">: {caption}</span>
          <Icon
            name="chevronDown"
            size={13}
            className="transition-transform duration-200 group-open:rotate-180"
          />
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[280px] text-left tabular-nums">
            <caption className="sr-only">{caption}</caption>
            <thead className="text-[12px] text-ink-faint">
              <tr>
                <th scope="col" className="py-1.5 pr-3 font-normal">
                  Período
                </th>
                {series.map((s) => (
                  <th
                    key={s.key}
                    scope="col"
                    className="py-1.5 pr-3 text-right font-normal"
                  >
                    {s.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {columns.map((c) => (
                <tr key={c.label} className="border-border border-t">
                  <th scope="row" className="py-1.5 pr-3 font-normal text-ink">
                    {c.title}
                  </th>
                  {series.map((s) => (
                    <td key={s.key} className="py-1.5 pr-3 text-right text-ink">
                      {fmt(c.values[s.key] ?? 0)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
