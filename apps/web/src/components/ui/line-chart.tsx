"use client";

import { useEffect, useId, useRef, useState } from "react";

export type Series = {
  key: string;
  label: string;
  color: string;
  values: (number | null)[];
  fill?: boolean;
};

type LineChartProps = {
  labels: string[];
  /** Linha extra por ponto na dica ao passar o mouse (ex.: versão e hora da rodada) */
  hints?: string[];
  series: Series[];
  height?: number;
  /** Eixo em porcentagem (0–100) */
  yTicks?: number[];
  ariaLabel: string;
  legend?: boolean;
  /** Etiqueta no último ponto da primeira série */
  endBadge?: boolean;
  dots?: boolean;
};

/** Linhas suaves com área clara, mira e dica ao passar o mouse. Um eixo só. */
export function LineChart({
  labels,
  hints,
  series,
  height = 200,
  yTicks = [50, 100],
  ariaLabel,
  legend = true,
  endBadge,
  dots,
}: LineChartProps) {
  const [hover, setHover] = useState<number | null>(null);
  const [W, setW] = useState(640);
  const ref = useRef<SVGSVGElement>(null);
  const wrap = useRef<HTMLDivElement>(null);

  // Mede a largura real para o texto do eixo não encolher com a escala
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) =>
      setW(Math.max(260, Math.round(e.contentRect.width))),
    );
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const gid = useId();
  const padL = 34;
  const padR = 14;
  const padT = 10;
  const padB = 22;
  const lo = Math.min(...yTicks, 0);
  const hi = Math.max(...yTicks);
  const n = labels.length;
  const x = (i: number) =>
    n <= 1 ? padL : padL + (i / (n - 1)) * (W - padL - padR);
  const y = (v: number) =>
    padT + (1 - (v - lo) / (hi - lo)) * (height - padT - padB);

  const path = (vals: (number | null)[]) => {
    const pts = vals
      .map((v, i) => (v == null ? null : ([x(i), y(v)] as const)))
      .filter((p) => p !== null);
    if (pts.length < 2) return "";
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1];
      const [x1, y1] = pts[i];
      const cx = (x0 + x1) / 2;
      d += ` C${cx} ${y0} ${cx} ${y1} ${x1} ${y1}`;
    }
    return d;
  };

  const onMove = (e: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box || n === 0) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - padL) / (W - padL - padR)) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  // Dica ao lado da mira (nunca em cima do ponto) e abaixo das linhas; com notas baixas, acima
  const tipStyle = (i: number): React.CSSProperties => {
    const vals = series
      .map((s) => s.values[i])
      .filter((v): v is number => v != null);
    const topY = y(Math.max(...vals, lo));
    const lowY = y(Math.min(...vals, hi));
    const right = x(i) > W / 2;
    const below = lowY + 12 < height * 0.55;
    return {
      left: `${(x(i) / W) * 100}%`,
      top: `${((below ? lowY + 12 : topY - 12) / height) * 100}%`,
      transform: `translate(${right ? "calc(-100% - 12px)" : "12px"}, ${below ? "0" : "-100%"})`,
    };
  };

  const first = series[0];
  const lastIdx = first ? first.values.findLastIndex((v) => v != null) : -1;

  return (
    <div ref={wrap} className="relative">
      {legend ? (
        <ul className="mb-2 flex flex-wrap justify-end gap-x-5 gap-y-1 text-[12.5px] text-ink">
          {series.map((s) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span
                className="size-2.5 rounded-full"
                style={{ background: s.color }}
              />
              {s.label}
            </li>
          ))}
        </ul>
      ) : null}
      {/* A dica se posiciona em relação ao gráfico, sem contar a altura da legenda */}
      <div className="relative">
        <svg
          ref={ref}
          viewBox={`0 0 ${W} ${height}`}
          className="block h-auto w-full touch-none"
          role="img"
          aria-label={ariaLabel}
          onPointerMove={onMove}
          onPointerLeave={() => setHover(null)}
        >
          <defs>
            {series.map((s) => (
              <linearGradient
                key={s.key}
                id={`${gid}-${s.key}`}
                x1="0"
                x2="0"
                y1="0"
                y2="1"
              >
                <stop offset="0%" stopColor={s.color} stopOpacity="0.16" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0" />
              </linearGradient>
            ))}
          </defs>
          {yTicks.map((t) => (
            <g key={t}>
              <line
                x1={padL}
                x2={W - padR}
                y1={y(t)}
                y2={y(t)}
                stroke="var(--border)"
                strokeDasharray="3 4"
              />
              <text x={0} y={y(t) + 4} fontSize="11" fill="var(--ink-soft)">
                {t}%
              </text>
            </g>
          ))}
          {labels.map((l, i) =>
            n <= 8 || i % Math.ceil(n / 8) === 0 || i === n - 1 ? (
              <text
                key={`${l}@${x(i).toFixed(0)}`}
                x={x(i)}
                y={height - 4}
                fontSize="10.5"
                fill="var(--ink-soft)"
                textAnchor="middle"
              >
                {l}
              </text>
            ) : null,
          )}
          {dots
            ? series.map((s) =>
                s.values.map((v, i) =>
                  v == null ? null : (
                    <circle
                      // biome-ignore lint/suspicious/noArrayIndexKey: um ponto por rodada, posição fixa
                      key={`${s.key}-${i}`}
                      cx={x(i)}
                      cy={y(v)}
                      r="3.5"
                      fill={s.color}
                      stroke="var(--surface)"
                      strokeWidth="1.5"
                    />
                  ),
                ),
              )
            : null}
          {series.map((s) => {
            const d = path(s.values);
            if (!d) return null;
            const firstI = s.values.findIndex((v) => v != null);
            const lastI = s.values.findLastIndex((v) => v != null);
            return (
              <g key={s.key}>
                {s.fill ? (
                  <path
                    d={`${d} L${x(lastI)} ${height - padB} L${x(firstI)} ${height - padB}Z`}
                    fill={`url(#${gid}-${s.key})`}
                  />
                ) : null}
                <path
                  d={d}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinecap="round"
                  pathLength={1}
                  style={{
                    strokeDasharray: 1,
                    ["--len" as string]: "1",
                    animation: "draw 1200ms var(--ease-out) both",
                  }}
                />
              </g>
            );
          })}
          {endBadge && first && lastIdx >= 0 ? (
            <g>
              <circle
                cx={x(lastIdx)}
                cy={y(first.values[lastIdx] as number)}
                r="4"
                fill={first.color}
                stroke="var(--surface)"
                strokeWidth="2"
              />
              <rect
                x={x(lastIdx) - 20}
                y={y(first.values[lastIdx] as number) - 28}
                width="40"
                height="18"
                rx="9"
                fill={first.color}
              />
              <text
                x={x(lastIdx)}
                y={y(first.values[lastIdx] as number) - 15}
                fontSize="10.5"
                fill="var(--on-accent)"
                textAnchor="middle"
                fontWeight="600"
              >
                {Math.round(first.values[lastIdx] as number)}%
              </text>
            </g>
          ) : null}
          {hover !== null ? (
            <g pointerEvents="none">
              <line
                x1={x(hover)}
                x2={x(hover)}
                y1={padT}
                y2={height - padB}
                stroke="var(--ink-faint)"
                strokeWidth="1"
              />
              {series.map((s) =>
                s.values[hover] != null ? (
                  <circle
                    key={s.key}
                    cx={x(hover)}
                    cy={y(s.values[hover] as number)}
                    r="4"
                    fill={s.color}
                    stroke="var(--surface)"
                    strokeWidth="2"
                  />
                ) : null,
              )}
            </g>
          ) : null}
        </svg>
        {hover !== null ? (
          <div
            className="pointer-events-none absolute z-10 whitespace-nowrap rounded-[10px] border border-border bg-surface px-3 py-2 text-[12px] shadow-[var(--shadow-card)]"
            style={tipStyle(hover)}
          >
            <p className="font-medium text-ink">{labels[hover]}</p>
            {hints?.[hover] ? (
              <p className="text-ink-faint">{hints[hover]}</p>
            ) : null}
            {series.map((s) =>
              s.values[hover] != null ? (
                <p
                  key={s.key}
                  className="mt-0.5 flex items-center justify-between gap-3 text-ink-soft"
                >
                  <span className="flex items-center gap-1.5">
                    <span
                      className="size-2 rounded-full"
                      style={{ background: s.color }}
                    />
                    {s.label}
                  </span>
                  <span className="text-ink tabular-nums">
                    {Math.round(s.values[hover] as number)}%
                  </span>
                </p>
              ) : null,
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
