import type { ExtractedData, Extraction } from "../types";

/** ok: o que se espera; atencao: pede o olhar da equipe; sem_dado: os arquivos não permitem dizer. */
export type CheckState = "ok" | "atencao" | "sem_dado";
export type CheckRow = {
  key: string;
  label: string;
  state: CheckState;
  /** Resposta curta, em palavras (a cor só reforça). */
  answer: string;
  detail?: string;
};

type File = { filename: string; extraction?: Extraction | null };
type Money = { descricao: string; valor: number; moeda: string };

// Limite da política KYC fictícia para aporte com comprovação de cada parcela
const USD_LIMIT = 50_000;

export const money = ({ valor, moeda }: Money) => {
  try {
    return valor.toLocaleString("pt-BR", {
      style: "currency",
      currency: moeda,
    });
  } catch {
    // Código de moeda fora do ISO: mostra como veio
    return `${moeda} ${valor.toLocaleString("pt-BR")}`;
  }
};

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
const cep = (s: string) => s.match(/\d{5}-?\d{3}/)?.[0].replace("-", "");

/** Mesmo endereço: pelo CEP quando os dois têm, senão pelo texto sem acento, caixa e pontuação. */
export function sameAddress(a: string, b: string) {
  const [ca, cb] = [cep(a), cep(b)];
  return ca && cb ? ca === cb : norm(a) === norm(b);
}

export const isSuspicious = (e?: Extraction | null) =>
  e?.data?.alertas.includes("instrucao_suspeita") ?? false;

/**
 * Quadro "conferência sugerida" contra a política KYC, a partir do que a Lina leu dos arquivos.
 * É sugestão: só usa arquivos lidos e sem instrução suspeita, e nunca diz que o cadastro está aprovado.
 */
export function suggestedCheck(files: File[]) {
  const read: { filename: string; data: ExtractedData }[] = [];
  const unread: string[] = [];
  const suspicious: string[] = [];
  for (const f of files) {
    if (isSuspicious(f.extraction)) suspicious.push(f.filename);
    else if (f.extraction?.status === "lido" && f.extraction.data)
      read.push({ filename: f.filename, data: f.extraction.data });
    else unread.push(f.filename);
  }
  const ofType = (t: ExtractedData["tipoDocumento"]) =>
    read.find((r) => r.data.tipoDocumento === t);

  const has = (
    key: string,
    label: string,
    t: ExtractedData["tipoDocumento"],
    missing: string,
  ): CheckRow => {
    const found = ofType(t);
    if (found)
      return {
        key,
        label,
        state: "ok",
        answer: "Encontrado",
        detail: found.filename,
      };
    // O arquivo ainda não lido pode ser justamente este: não afirma que falta
    return unread.length
      ? { key, label, state: "sem_dado", answer: `${missing} entre os lidos` }
      : { key, label, state: "atencao", answer: missing };
  };

  const ficha = ofType("ficha_cadastral");
  const comprovante = ofType("comprovante_endereco");
  const [a, b] = [
    ficha?.data.campos.endereco,
    comprovante?.data.campos.endereco,
  ];
  const address: CheckRow =
    a && b
      ? sameAddress(a, b)
        ? {
            key: "endereco",
            label: "Endereço da ficha e do comprovante",
            state: "ok",
            answer: "Confere",
          }
        : {
            key: "endereco",
            label: "Endereço da ficha e do comprovante",
            state: "atencao",
            answer: "Diverge",
            detail: `Ficha: ${a}\nComprovante: ${b}`,
          }
      : {
          key: "endereco",
          label: "Endereço da ficha e do comprovante",
          state: "sem_dado",
          answer: "Sem os dois para comparar",
        };

  const values = read.flatMap((r) => r.data.campos.valores ?? []);
  const usd = values.filter((v) => v.moeda.toUpperCase() === "USD");
  const top = usd.length ? Math.max(...usd.map((v) => v.valor)) : null;
  const gaps = read.flatMap((r) => r.data.campos.parcelasSemEvidencia ?? []);
  const proof = ofType("comprovante_renda") ?? ofType("declaracao_financeira");
  const label = "Aporte acima de US$ 50 mil com comprovação";
  const aporte: CheckRow =
    top === null
      ? {
          key: "aporte",
          label,
          state: "sem_dado",
          answer: "Sem valor em dólar nos arquivos",
        }
      : top <= USD_LIMIT
        ? {
            key: "aporte",
            label,
            state: "ok",
            answer: "Abaixo do limite",
            detail: `Maior valor em dólar: ${money({ descricao: "", valor: top, moeda: "USD" })}`,
          }
        : gaps.length
          ? {
              key: "aporte",
              label,
              state: "atencao",
              answer: "Acima, com parcela sem comprovação",
              detail: `Sem comprovação: ${gaps.map((g) => `${money(g)} (${g.descricao})`).join("; ")}`,
            }
          : ofType("declaracao_origem") && proof
            ? {
                key: "aporte",
                label,
                state: "ok",
                answer: "Acima, com declaração e comprovantes",
                detail: "Confira se cada parcela tem comprovação.",
              }
            : {
                key: "aporte",
                label,
                state: "atencao",
                answer: "Acima, sem comprovação",
              };

  const peps = read.map((r) => r.data.campos.pep).filter((p) => p != null);
  const pep: CheckRow = peps.includes(true)
    ? {
        key: "pep",
        label: "Pessoa politicamente exposta",
        state: "atencao",
        answer: "Declarou que é",
      }
    : peps.includes(false)
      ? {
          key: "pep",
          label: "Pessoa politicamente exposta",
          state: "ok",
          answer: "Declarou que não é",
        }
      : {
          key: "pep",
          label: "Pessoa politicamente exposta",
          state: "sem_dado",
          answer: "Não declarado",
        };

  return {
    rows: [
      has("ficha", "Ficha cadastral", "ficha_cadastral", "Não encontrada"),
      has(
        "comprovante",
        "Comprovante de endereço",
        "comprovante_endereco",
        "Não encontrado",
      ),
      has(
        "origem",
        "Declaração de origem dos recursos",
        "declaracao_origem",
        "Não encontrada",
      ),
      address,
      aporte,
      pep,
    ],
    unread,
    suspicious,
  };
}
