// Cada documento ganha a cor de um bastão de massinha da Lina e um nome curto.
export type Clay = "regulamento" | "taxas" | "kyc" | "faq" | "outro";

const KINDS: { match: RegExp; clay: Clay; label: string }[] = [
  { match: /regulamento/i, clay: "regulamento", label: "Regulamento" },
  { match: /taxa/i, clay: "taxas", label: "Tabela de taxas" },
  {
    match: /kyc|documentos de teste|cadastro/i,
    clay: "kyc",
    label: "Política KYC",
  },
  { match: /faq|perguntas frequentes/i, clay: "faq", label: "FAQ" },
];

export function docKind(nameOrTitle: string): { clay: Clay; label: string } {
  const kind = KINDS.find((k) => k.match.test(nameOrTitle));
  return (
    kind ?? { clay: "outro", label: nameOrTitle.replace(/\.(md|pdf)$/i, "") }
  );
}

export const shortDocName = (title: string) => {
  const kind = docKind(title);
  if (kind.clay !== "outro") return kind.label;
  return title
    .replace(/\s*[—-]\s*FICT[ÍI]CIO\s*$/i, "")
    .replace(/\s+da Estrutura Horizonte\s*$/i, "")
    .trim();
};

export type DocItem = { item: string; heading: string; body: string };
export type ParsedDoc = { title: string; header: string; items: DocItem[] };

/** Lê o Markdown do cenário (# título, cabeçalho, ## item numerado). Também aceita texto de PDF. */
export function parseDoc(text: string): ParsedDoc {
  const [head, ...sections] = text.split(/^## /m);
  const title = head.match(/^# (.+)$/m)?.[1]?.trim() ?? "Documento";
  const header = head.replace(/^# .+$/m, "").trim();
  const items = sections.map((section) => {
    const [first, ...rest] = section.split("\n");
    const match = first.match(/^(\d+(?:\.\d+)*)\s+(.+)$/);
    return {
      item: match?.[1] ?? "",
      heading: (match?.[2] ?? first).trim(),
      body: rest.join("\n").trim(),
    };
  });
  return { title, header, items };
}

const months = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

/** "2026-10-01" → "01 out 2026" (sem fuso: é uma data de calendário). */
export function formatDay(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-");
  return `${d} ${months[Number(m) - 1]} ${y}`;
}

export function formatDateTime(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(iso));
}

export const todayInSaoPaulo = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
    new Date(),
  );

/** Protocolo curto e legível a partir do UUID. */
export const protocolOf = (id: string) =>
  `HZ-${id.replaceAll("-", "").slice(0, 6).toUpperCase()}`;
