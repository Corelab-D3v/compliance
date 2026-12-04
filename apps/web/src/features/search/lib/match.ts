// Funções puras da pesquisa do console: servem ao servidor (filtro) e ao navegador (destaque).

/** Minúsculas e sem acento: "AÇÃO" e "acao" viram o mesmo texto. */
export const fold = (s: string) =>
  s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Termos da busca, já dobrados. */
export const terms = (query: string) =>
  fold(query).split(/\s+/).filter(Boolean);

/** Texto dobrado caractere a caractere, com o índice de cada caractere no original (para destacar o trecho certo). */
function foldWithMap(text: string) {
  let out = "";
  const map: number[] = [];
  for (let i = 0; i < text.length; i++) {
    for (const ch of fold(text[i])) {
      out += ch;
      map.push(i);
    }
  }
  return { out, map };
}

/** Faixas [início, fim) do texto original onde algum termo aparece, já unidas. */
export function matchRanges(text: string, ts: string[]): [number, number][] {
  const { out, map } = foldWithMap(text);
  const raw: [number, number][] = [];
  for (const t of ts) {
    for (let at = out.indexOf(t); at !== -1; at = out.indexOf(t, at + 1)) {
      raw.push([map[at], map[at + t.length - 1] + 1]);
    }
  }
  raw.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const r of raw) {
    const last = merged.at(-1);
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([...r]);
  }
  return merged;
}

export type Segment = { text: string; hit: boolean };

/** Texto em pedaços, marcando o que bateu com a busca. */
export function highlight(text: string, query: string): Segment[] {
  const out: Segment[] = [];
  let pos = 0;
  // "de", "a", "o" acenderiam o texto todo: só destacam quando a busca não tem palavra maior
  const ts = terms(query);
  const long = ts.filter((t) => t.length >= 3);
  for (const [a, b] of matchRanges(text, long.length ? long : ts)) {
    if (a > pos) out.push({ text: text.slice(pos, a), hit: false });
    out.push({ text: text.slice(a, b), hit: true });
    pos = b;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hit: false });
  return out;
}

/**
 * Nota do item para a busca: -1 se algum termo não aparece em nenhum campo.
 * Menor é melhor: 0 o título começa com o termo, 1 começo de palavra no título, 2 outro lugar.
 */
export function score(ts: string[], title: string, ...fields: string[]) {
  if (!ts.length) return -1;
  const t = fold(title);
  const all = [t, ...fields.map(fold)].join("\n");
  if (!ts.every((x) => all.includes(x))) return -1;
  if (t.startsWith(ts[0])) return 0;
  if (
    ts.some((x) => new RegExp(`(^|[^\\p{L}\\p{N}])${escapeRe(x)}`, "u").test(t))
  )
    return 1;
  return 2;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Os melhores primeiro; empate mantém a ordem de chegada (mais recente primeiro). */
export function rank<T>(
  items: T[],
  scoreOf: (item: T) => number,
  max: number,
): { hits: T[]; total: number } {
  const found = items
    .map((item, i) => ({ item, s: scoreOf(item), i }))
    .filter((x) => x.s >= 0)
    .sort((a, b) => a.s - b.s || a.i - b.i);
  return { hits: found.slice(0, max).map((x) => x.item), total: found.length };
}

/**
 * Agrupa as camadas de um tipo (ex.: documentos inteiros, depois itens): cada camada ordenada pela nota,
 * camadas na ordem dada, no máximo `max` no total. `s` é a nota de `score` (-1 = não bateu).
 */
export function topHits<T extends { s: number }>(layers: T[][], max: number) {
  const ranked = layers.map((layer) => rank(layer, (x) => x.s, max));
  return {
    hits: ranked.flatMap((x) => x.hits).slice(0, max),
    total: ranked.reduce((n, x) => n + x.total, 0),
  };
}

/** Trecho em volta do primeiro termo encontrado, para mostrar onde bateu num texto longo. */
export function snippet(text: string, ts: string[], radius = 70) {
  const flat = text.replace(/\s+/g, " ").trim();
  const [first] = matchRanges(flat, ts);
  if (!first || flat.length <= radius * 2) return flat.slice(0, radius * 2);
  const start = Math.max(0, first[0] - radius / 2);
  const end = Math.min(flat.length, start + radius * 2);
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`;
}

/**
 * O navegador nunca recebe o IP completo. IPv4 sai como a API já mostra (último octeto vira "x");
 * IPv6 fica com os dois primeiros grupos. Vale também para um IP que a API mande inteiro.
 */
export function maskIp(ip: string) {
  const v4 = ip.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})\.(\d{1,3}|x)$/);
  if (v4) return `${v4[1]}.x`;
  if (ip.includes(":")) {
    const [a, b] = ip.split(":");
    return a ? `${a}:${b || "0"}:…` : "IP oculto";
  }
  return "IP oculto";
}

/** IPv4 completos dentro de um texto livre (resumo de incidente) também saem mascarados. */
export const maskIpsIn = (text: string) =>
  text.replace(/\b\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}\b/g, maskIp);

/** O assistente acrescenta um número de controle no fim da pergunta: ele não ajuda a ler. */
export const cleanQuestion = (q: string) => q.replace(/\s*\(\d{6,}\)\s*$/, "");
