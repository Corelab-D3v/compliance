import type { ComparedRun, CompareOption } from "../types";

/** Sonnet só vetor → grafo antes da calibração → grafo calibrado, nessa ordem. */
export const CALIBRATION_IDS = [
  "1966be28-6ad3-461c-92e8-ae2f6391a315",
  "7d0d439a-8a7d-49c4-8cca-3e49ea6abc77",
  "cc0c9204-9529-46ce-be2a-85e93c308bbc",
] as const;

/** Reserva quando a API de opções falha: Claude Sonnet e Nemotron 3 Ultra no prompt v17, mesma prova de 55 perguntas e grafo calibrado. */
export const DEFAULT_MODEL_IDS = [
  "e8016999-4526-49ce-ba90-eb7cf1e2ea8d",
  "c7b01e5c-3a21-490e-9a9b-91aa67c29617",
] as const;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** `?rodada=a&rodada=b…` vira 2 a 4 ids únicos; qualquer outra coisa é null. */
export function pickedIds(param: string | string[] | undefined) {
  const ids = [...new Set([param ?? []].flat().filter((id) => UUID.test(id)))];
  return ids.length >= 2 && ids.length <= 4 ? ids : null;
}

export const parseIds = (param: string | string[] | undefined): string[] =>
  pickedIds(param) ?? [...DEFAULT_MODEL_IDS];

/** Par padrão do seletor: a melhor rodada e a melhor de outro modelo, de preferência na mesma prova. */
export function defaultPair(options: CompareOption[]): string[] | null {
  const [a] = options;
  if (!a) return null;
  const other = options.filter((o) => o.model !== a.model);
  const b =
    other.find((o) => o.questionCount === a.questionCount) ??
    other[0] ??
    options[1];
  return b ? [a.id, b.id] : null;
}

export const secs = (ms: number) =>
  `${(ms / 1000).toFixed(1).replace(".", ",")} s`;

const short = (m: string) => m.split("/").at(-1) ?? m;

export const modelLabel = (r: ComparedRun) =>
  r.ensembleMembers
    ? `Ensemble · ${r.ensembleMembers.length} modelos`
    : short(r.chatModel);

export const membersLabel = (r: ComparedRun) =>
  r.ensembleMembers?.map(short).join(" + ") ?? null;

const MODE: Record<NonNullable<ComparedRun["graphCalibration"]>, string> = {
  "sem grafo": "só busca vetorial",
  "antes da calibração": "vetor + grafo, antes da calibração",
  calibrado: "vetor + grafo calibrado",
};

export const modeLabel = (r: {
  graphCalibration?: ComparedRun["graphCalibration"] | undefined;
  retrievalMode?: string | null;
}) =>
  r.graphCalibration
    ? MODE[r.graphCalibration]
    : (r.retrievalMode ?? "busca não registrada");

/** Os parâmetros da fusão vetor + grafo em frases de quem não é da área. */
export function fusionText(f: NonNullable<ComparedRun["fusion"]>): string[] {
  const out: string[] = [];
  if (f.maxInserts != null)
    out.push(
      `O grafo pode acrescentar no máximo ${f.maxInserts} ${f.maxInserts === 1 ? "item" : "itens"} que a busca vetorial não achou.`,
    );
  out.push(
    f.vectorWeight === f.graphWeight
      ? "Na ordem final, o que veio do grafo e o que veio da busca vetorial pesam igual."
      : `Na ordem final, a busca vetorial pesa ${f.vectorWeight} e o grafo pesa ${f.graphWeight}.`,
  );
  out.push(
    f.hubDamping === 0
      ? "Itens ligados a muitos outros não perdem força por isso."
      : `Itens ligados a muitos outros perdem força (fator ${f.hubDamping}).`,
  );
  out.push(
    `As duas listas são juntadas pela posição de cada trecho em cada uma (fusão RRF, k = ${f.rrfK}).`,
  );
  return out;
}

const CHECK: Record<string, string> = {
  action: "agiu diferente do gabarito",
  citation: "citou a fonte errada",
  facts: "faltou o dado pedido",
  forbidden: "escreveu um valor proibido",
  rewrite: "reescreveu mal a pergunta",
};

/** O que deu errado numa pergunta, a partir dos critérios do eval que falharam. */
export function failureText(f: {
  reason: string | null;
  checks: string[];
}): string {
  const parts = f.checks.map((c) => CHECK[c] ?? c);
  if (f.reason === "ai_error") parts.unshift("o modelo falhou ao responder");
  return parts.join(", ") || "reprovada";
}

const median = (r: ComparedRun) => r.latency.total?.medianMs ?? 0;
const fullName = (r: ComparedRun) =>
  r.ensembleMembers
    ? `o ensemble de ${r.ensembleMembers.length} modelos`
    : `${modelLabel(r)} (${modeLabel(r)})`;
const capital = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/**
 * Uma frase com o custo do acerto extra: a rodada que mais acerta contra a melhor entre as mais
 * rápidas que ela. Só compara rodadas com tempo medido e a mesma prova (mesmo total de perguntas).
 */
export function tradeoff(runs: ComparedRun[]): string | null {
  const timed = runs.filter((r) => r.latency.total);
  const byScore = (a: ComparedRun, b: ComparedRun) =>
    b.totals.pass.ok - a.totals.pass.ok || median(a) - median(b);
  const best = timed.toSorted(byScore)[0];
  if (!best) return null;
  const rival = timed
    .filter(
      (r) =>
        r.id !== best.id &&
        r.totals.pass.total === best.totals.pass.total &&
        median(r) < median(best),
    )
    .toSorted(byScore)[0];
  if (!rival)
    return timed.length > 1
      ? capital(
          `${fullName(best)} acerta mais e não é mais lento que as outras rodadas.`,
        )
      : null;
  const d = best.totals.pass.ok - rival.totals.pass.ok;
  const ratio = (median(best) / median(rival)).toFixed(1).replace(".", ",");
  return capital(
    `${fullName(best)} acerta ${d} ${d === 1 ? "pergunta" : "perguntas"} a mais que ${fullName(rival)}, mas leva ${ratio} vezes o tempo: ${secs(median(best))} contra ${secs(median(rival))} na mediana.`,
  );
}
