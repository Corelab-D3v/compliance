import { cn } from "@/lib/cn";

/** Linha mínima de tendência para os cards de número. */
export function Sparkline({
  values,
  className,
}: {
  values: number[];
  className?: string;
}) {
  if (values.length < 2)
    return <span className={cn("block h-8 w-[54px]", className)} />;
  const w = 54;
  const h = 30;
  const max = Math.max(...values);
  const min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * (w - 4) + 2,
    h - 3 - ((v - min) / span) * (h - 8),
  ]);
  const d = pts
    .map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join(" ");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      className={cn("text-teal", className)}
    >
      <path
        d={d}
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lx} cy={ly} r="2.5" fill="currentColor" />
    </svg>
  );
}

/** Anel de progresso, com o número no meio. */
export function Ring({
  value,
  size = 132,
  stroke = 12,
  label,
  className,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  className?: string;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn("relative shrink-0", className)}
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={label ?? `${Math.round(pct)}%`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--teal-soft)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--teal)"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(pct / 100) * c} ${c}`}
          style={{
            ["--len" as string]: `${c}`,
            strokeDashoffset: 0,
            animation: "draw 1100ms var(--ease-out) both",
          }}
        />
      </svg>
      <span
        className="serif absolute inset-0 grid place-items-center text-ink"
        style={{ fontSize: size * 0.24 }}
      >
        {Math.round(pct)}%
      </span>
    </div>
  );
}

/** Barra horizontal com rótulo em cima e valor à direita. */
export function Bar({
  label,
  value,
  tone = "var(--teal)",
  big,
}: {
  label: string;
  value: number;
  tone?: string;
  big?: boolean;
}) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div>
      <p className={cn("text-ink", big ? "text-[14.5px]" : "text-[12.5px]")}>
        {label}
      </p>
      <div className="mt-1.5 flex items-center gap-3">
        <div
          className={cn(
            "flex-1 overflow-hidden rounded-full bg-surface-3",
            big ? "h-2" : "h-1.5",
          )}
        >
          <div
            className="h-full rounded-full"
            style={{
              width: `${pct}%`,
              background: tone,
              transition: "width 900ms var(--ease-out)",
            }}
          />
        </div>
        <span
          className={cn(
            "w-11 text-right text-ink tabular-nums",
            big ? "text-[14px]" : "text-[12.5px]",
          )}
        >
          {Math.round(pct)}%
        </span>
      </div>
    </div>
  );
}
