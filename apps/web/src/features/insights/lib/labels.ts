const DOCS: Record<string, string> = {
  regulamento: "Regulamento",
  "tabela de taxa": "Taxas",
  "pergunta frequente": "FAQ",
  "politica de documento de teste": "KYC",
  "politica de perfil do investidor": "Perfil do investidor",
  "termo de ciencia de risco": "Termo de riscos",
  "politica de comunicacao e canal de atendimento": "Comunicações",
};

const ORDER = Object.keys(DOCS);

const ACCENTS: Record<string, string> = {
  "revisao humana": "revisão humana",
  liquidacao: "liquidação",
  aquisicao: "aquisição",
  cambio: "câmbio",
  seguranca: "segurança",
  adequacao: "adequação",
  transferencia: "transferência",
  versao: "versão",
  pendencia: "pendência",
  reclamacao: "reclamação",
  endereco: "endereço",
  divergencia: "divergência",
};

export const conceptLabel = (id: string) => ACCENTS[id] ?? id;

export const docLabel = (id: string, title: string) =>
  DOCS[id] ??
  title
    .replace(/\s*[—–-]\s*FICT[IÍ]CIO\s*$/i, "")
    .replace(/ da Estrutura Horizonte/, "");

export const docOrder = (id: string) => {
  const i = ORDER.indexOf(id);
  return i === -1 ? ORDER.length : i;
};

export const GROUP_BG = [
  "bg-graph-1",
  "bg-graph-2",
  "bg-graph-3",
  "bg-graph-4",
  "bg-graph-5",
  "bg-graph-6",
  "bg-graph-7",
];

export const GROUP_FILL = [
  "fill-graph-1",
  "fill-graph-2",
  "fill-graph-3",
  "fill-graph-4",
  "fill-graph-5",
  "fill-graph-6",
  "fill-graph-7",
];

export const GROUP_STROKE = [
  "stroke-graph-1",
  "stroke-graph-2",
  "stroke-graph-3",
  "stroke-graph-4",
  "stroke-graph-5",
  "stroke-graph-6",
  "stroke-graph-7",
];

export const groupBg = (g: number) => GROUP_BG[g % GROUP_BG.length];
export const groupFill = (g: number) =>
  g < 0 ? "fill-graph-concept" : GROUP_FILL[g % GROUP_FILL.length];
export const groupStroke = (g: number) =>
  g < 0 ? "stroke-graph-concept" : GROUP_STROKE[g % GROUP_STROKE.length];
