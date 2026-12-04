import type { DroppedHit, GraphReason, Trace } from "../types";
import { conceptLabel, docLabel } from "./labels";

// Rótulo dos saltos vem do arquivo do corpus: "faq-v1.md#4.2"
const FILES: Record<string, string> = {
  regulamento: "Regulamento",
  taxas: "Taxas",
  faq: "FAQ",
  kyc: "KYC",
  "perfil-investidor": "Perfil do investidor",
  "termo-riscos": "Termo de riscos",
  comunicacoes: "Comunicações",
};

/** "faq-v1.md#4.2" → "item 4.2 · FAQ v1"; formato desconhecido volta como veio. */
export function fileRef(rotulo: string) {
  const m = /^(.+)-v(\d+)\.md#(.+)$/.exec(rotulo);
  if (!m) return rotulo;
  return `item ${m[3]} · ${FILES[m[1]] ?? m[1]} v${m[2]}`;
}

/** `validFrom` do grafo é timestamp em ms; aceita ISO também. */
export function dayLabel(v: string) {
  const d = /^\d+$/.test(v) ? new Date(Number(v)) : new Date(v);
  if (Number.isNaN(d.getTime())) return v;
  return d.toISOString().slice(0, 10).split("-").reverse().join("/");
}

/** ALTERA vale nos dois sentidos: com data antiga, a versão nova passa pontos para a antiga. */
function newerSource(rotulo: string, versao?: string | null) {
  const from = /-v(\d+)\.md#/.exec(rotulo)?.[1];
  const mine = Number.parseInt(versao ?? "", 10);
  return from != null && !Number.isNaN(mine) && Number(from) > mine;
}

/** Por que o grafo pontuou o item, em português. `versao` é a do próprio item. */
export function reasonText(r: GraphReason, versao?: string | null) {
  switch (r.tipo) {
    case "TRATA_DE":
      return `trata de ${conceptLabel(r.de)}`;
    case "DOCUMENTO":
      return `é do documento citado (${docLabel(r.de, r.de)})`;
    case "ITEM":
      return `é o item ${r.de} citado na pergunta`;
    case "DATA":
      return `mudou na data citada (${dayLabel(r.de)})`;
    case "PREVALECE_SOBRE":
      return `${docLabel(r.de, r.de)} prevalece em caso de conflito`;
    case "CITA":
      return `citado pelo ${fileRef(r.rotulo)}`;
    case "ALTERA":
      return newerSource(r.rotulo, versao)
        ? `a versão seguinte ainda não vale (${fileRef(r.rotulo)})`
        : `altera a versão anterior (${fileRef(r.rotulo)})`;
  }
}

/** Motivos do mais forte para o mais fraco. */
export const topReasons = (reasons: GraphReason[]) =>
  reasons.toSorted((a, b) => b.pontos - a.pontos);

/** Por que um item sugerido pelo grafo não foi ao modelo. */
export function dropText(
  reason: DroppedHit["reason"],
  maxInserts: number | null,
) {
  switch (reason) {
    case "vigencia":
      return "fora da vigência na data da pergunta";
    case "minimo":
      return "pontos abaixo de 25% do melhor item do grafo";
    case "top_k":
      return "abaixo dos primeiros do grafo (top-k)";
    case "sem_trecho":
      return "sem trecho no banco vetorial";
    case "limite_de_insercoes":
      return maxInserts == null
        ? "acima do limite de itens só do grafo"
        : `limite de ${maxInserts} ${maxInserts === 1 ? "inserção" : "inserções"} do grafo já usado`;
    case "fusao":
      return "perdeu na soma da fusão para trechos mais bem colocados";
  }
}

const nf = (digits: number) =>
  new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
export const num = (v: number, digits = 2) => nf(digits).format(v);

/** Parâmetros da fusão em frases curtas. */
export function fusionParams(t: Trace) {
  const f = t.fusion;
  const on = t.mode.graphRag === "on";
  const same = f.vectorWeight === f.graphWeight;
  return [
    {
      k: "GraphRAG",
      v: on ? "Ligado" : "Desligado",
      d: on
        ? "O grafo sugere itens e a fusão junta com a busca vetorial."
        : "Só a busca vetorial conta; o grafo fica de fora.",
    },
    {
      k: "Pesos",
      v: same
        ? "Iguais"
        : `Vetor ${num(f.vectorWeight)} · grafo ${num(f.graphWeight)}`,
      d: same
        ? "Estar em 1º no vetor vale o mesmo que estar em 1º no grafo."
        : "A posição numa lista vale mais que a mesma posição na outra.",
    },
    {
      k: "k do RRF",
      v: String(f.rrfK),
      d: `Cada lista dá peso ÷ (${f.rrfK} + posição). Quem aparece nas duas soma as partes.`,
    },
    {
      k: "Só do grafo",
      v:
        f.maxInserts == null
          ? "Sem limite"
          : `Até ${f.maxInserts} ${f.maxInserts === 1 ? "item" : "itens"}`,
      d: "Trechos que o vetor não trouxe e o grafo pode pôr na resposta.",
    },
    {
      k: "Item muito citado",
      v: f.hubDamping ? `Amortece ${num(f.hubDamping)}` : "Sem desconto",
      d: f.hubDamping
        ? "Quanto mais citado, menos pontos: evita que o mesmo item apareça em tudo."
        : "Item citado por muitos outros não perde pontos por isso.",
    },
  ];
}
