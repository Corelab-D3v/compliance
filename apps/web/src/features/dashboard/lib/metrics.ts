/** "2,1 s" (espaço que não quebra) a partir de milissegundos; null quando não há resposta no período. */
export const seconds = (ms: number | null) =>
  ms == null
    ? null
    : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1, minimumFractionDigits: ms < 10_000 ? 1 : 0 })}\u00a0s`;

/** "02/11" a partir de "2026-11-02" (dia do calendário, sem fuso). */
export const dayMonth = (iso: string) =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** Porcentagem inteira; "<1%" quando há casos mas o arredondamento daria zero. */
export const share = (part: number, total: number) => {
  if (!total) return "0%";
  const p = (part / total) * 100;
  return p > 0 && p < 1 ? "<1%" : `${Math.round(p)}%`;
};

/** Nome curto do modelo ("nvidia/nemotron-3-ultra" → "nemotron-3-ultra"). */
export const modelName = (model: string | null) =>
  model ? (model.split("/").at(-1) ?? model) : "Sem modelo (IA fora)";

/** Topo arredondado do eixo para a barra mais alta caber (1, 2, 5 × 10^n). */
export function niceMax(max: number) {
  if (max <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(max));
  const step = [1, 2, 5, 10].find((s) => s * pow >= max) ?? 10;
  return step * pow;
}
