import { LineChart } from "@/components/ui/line-chart";
import { dateBR, pct } from "@/lib/format";
import type { Evaluation } from "../types";
import { totalOf } from "./hub";

const COLORS = [
  "var(--series-1)",
  "var(--series-4)",
  "var(--series-2)",
  "var(--series-3)",
];

const short = (m: string) => m.split("/").at(-1) ?? m;
const hour = new Intl.DateTimeFormat("pt-BR", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "America/Sao_Paulo",
});

type Line = {
  model: string;
  scores: (number | null)[];
  best: number;
  runs: number;
};

export function ModelTimeline({ runs }: { runs: Evaluation[] }) {
  const scored = runs
    .map((e) => {
      const t = totalOf(e)?.pass;
      return t && t.total > 0
        ? { e, v: Math.round(pct(t.ok, t.total)), model: short(e.chatModel) }
        : null;
    })
    .filter((r) => r !== null);
  if (scored.length < 2) return null;

  const byModel = new Map<string, Line>();
  scored.forEach((r, i) => {
    const line = byModel.get(r.model) ?? {
      model: r.model,
      scores: scored.map(() => null),
      best: 0,
      runs: 0,
    };
    line.scores[i] = r.v;
    line.best = Math.max(line.best, r.v);
    line.runs += 1;
    byModel.set(r.model, line);
  });
  const lines = [...byModel.values()]
    .toSorted((a, b) => b.runs - a.runs || b.best - a.best)
    .slice(0, COLORS.length);
  const top = lines.toSorted((a, b) => b.best - a.best)[0];
  const labels = scored.map((r) => dateBR(r.e.createdAt).slice(0, 5));
  // Várias rodadas no mesmo dia: a dica diz qual (versão do prompt e hora)
  const hints = scored.map((r) =>
    [r.e.promptVersion.match(/v\d+/)?.[0], hour.format(new Date(r.e.createdAt))]
      .filter(Boolean)
      .join(" · "),
  );

  return (
    <div className="space-y-5">
      <p className="max-w-[68ch] text-[16px] text-ink leading-relaxed">
        {`${scored.length} rodadas com ${byModel.size} ${byModel.size === 1 ? "modelo" : "modelos"}. Cada ponto é uma prova inteira; a linha mostra como cada modelo evoluiu com os ajustes de prompt e de busca. O melhor até agora:`}{" "}
        <span className="font-semibold">{top.model}</span>
        {`, com ${top.best}%.`}
      </p>
      <div className="rounded-[12px] border border-border px-4 pt-3 pb-2">
        <LineChart
          labels={labels}
          hints={hints}
          series={lines.map((l, i) => ({
            key: l.model,
            label: l.model,
            color: COLORS[i],
            values: l.scores,
          }))}
          height={240}
          yTicks={[50, 75, 100]}
          dots
          ariaLabel={`Nota de cada rodada da prova por modelo; o melhor foi ${top.model} com ${top.best}%`}
        />
      </div>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {lines.map((l, i) => {
          const last = l.scores.findLast((v) => v != null) ?? 0;
          return (
            <li
              key={l.model}
              className="rounded-[12px] border border-border px-4 py-3"
            >
              <p className="flex items-center gap-2 truncate text-[13px] text-ink-soft">
                <span
                  className="size-2.5 shrink-0 rounded-full"
                  style={{ background: COLORS[i] }}
                />
                <span className="truncate">{l.model}</span>
              </p>
              <p className="mt-1 font-semibold text-[24px] text-ink tabular-nums">
                {l.best}%
                <span className="ml-1.5 font-normal text-[12.5px] text-ink-faint">
                  melhor
                </span>
              </p>
              <p className="text-[12.5px] text-ink-faint tabular-nums">
                {`última ${last}% · ${l.runs} ${l.runs === 1 ? "rodada" : "rodadas"}`}
              </p>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
