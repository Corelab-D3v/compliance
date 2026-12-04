import "server-only";
import { DECISION } from "@/components/ui/decision-chip";
import {
  getDocument,
  listDocuments,
} from "@/features/documents/services/documents.service";
import type { OfficialDocument } from "@/features/documents/types";
import {
  listHandoffs,
  listInteractionPage,
} from "@/features/handoffs/services/handoffs.service";
import type { HandoffStatus } from "@/features/handoffs/types";
import { listIncidentPage } from "@/features/security/services/incidents.service";
import { type IncidentStatus, RULES } from "@/features/security/types";
import { parseDoc } from "@/lib/documents";
import { dateBR, timeBR } from "@/lib/format";
import {
  cleanQuestion,
  maskIp,
  maskIpsIn,
  score,
  snippet,
  terms,
  topHits,
} from "../lib/match";
import {
  MAX_PER_GROUP,
  SEARCH_LIMIT,
  type SearchGroup,
  type SearchHit,
  type SearchKind,
} from "../types";

type Scored = SearchHit & { s: number };
/** Camadas de um tipo e, quando a API filtrou, quantos bateram ao todo (não só os que vieram). */
type Found = { layers: Scored[][]; total?: number };
type Source = (q: string, ts: string[]) => Promise<Found>;

// A API já filtrou: o que bateu num campo que a nota não olha (ex.: a resposta) só fica por último
const rankOf = (s: number) => (s < 0 ? 3 : s);

// A mesma pergunta aparece muitas vezes no registro: a hora separa uma da outra
const when = (iso: string) => `${dateBR(iso)}, ${timeBR(iso)}`;

const HANDOFF: Record<HandoffStatus, NonNullable<SearchHit["badge"]>> = {
  pending: { label: "Pendente", tone: "orange" },
  in_progress: { label: "Em andamento", tone: "blue" },
  resolved: { label: "Resolvido", tone: "green" },
};

const INCIDENT: Record<IncidentStatus, NonNullable<SearchHit["badge"]>> = {
  open: { label: "Aberto", tone: "orange" },
  acknowledged: { label: "Em análise", tone: "blue" },
  resolved: { label: "Resolvido", tone: "green" },
};

const LABEL: Record<SearchKind, string> = {
  handoff: "Encaminhamentos",
  interaction: "Respostas registradas",
  incident: "Incidentes",
  document: "Documentos",
};

const handoffs: Source = async (q, ts) => {
  const { data, meta } = await listHandoffs(undefined, SEARCH_LIMIT, q);
  return {
    total: meta.total,
    layers: [
      data.map((h) => {
        const question = cleanQuestion(h.interaction.question);
        return {
          id: h.id,
          title: question,
          detail: h.resolution ?? "",
          meta: when(h.createdAt),
          href: `/equipe/fila?status=${h.status}&id=${h.id}`,
          badge: HANDOFF[h.status],
          s: rankOf(
            score(ts, question, HANDOFF[h.status].label, h.resolution ?? ""),
          ),
        };
      }),
    ],
  };
};

const interactions: Source = async (q, ts) => {
  const { data, meta } = await listInteractionPage({ limit: SEARCH_LIMIT, q });
  return {
    total: meta.total,
    layers: [
      data.map((it) => {
        const question = cleanQuestion(it.question);
        return {
          id: it.id,
          title: question,
          detail: "",
          meta: when(it.createdAt),
          href: `/equipe/respostas?id=${it.id}`,
          action: it.action,
          s: rankOf(score(ts, question, DECISION[it.action].label)),
        };
      }),
    ],
  };
};

const incidents: Source = async (q, ts) => {
  const { data, meta } = await listIncidentPage({ limit: SEARCH_LIMIT, q });
  return {
    total: meta.total,
    layers: [
      data.map((x) => {
        // Só o IP mascarado entra na busca e no resultado
        const ip = maskIp(x.ip);
        const summary = maskIpsIn(x.summary);
        const rule = RULES[x.rule].label;
        return {
          id: x.id,
          title: rule,
          detail: summary,
          meta: `${ip} · ${when(x.createdAt)}`,
          href: `/equipe/seguranca?status=${x.status}&id=${x.id}`,
          badge: INCIDENT[x.status],
          s: rankOf(score(ts, rule, summary, ip, INCIDENT[x.status].label)),
        };
      }),
    ],
  };
};

const docBadge = (d: OfficialDocument): SearchHit["badge"] =>
  d.active
    ? { label: "Ativo", tone: "green" }
    : { label: "Desativado", tone: "gray" };

const documents: Source = async (q, ts) => {
  // Só os documentos em que a API achou a busca; os itens vêm do texto das versões ativas (cada texto fica em cache)
  const docs = await listDocuments({ q });
  const texts = await Promise.allSettled(
    docs.filter((d) => d.active).map((d) => getDocument(d.id)),
  );
  const items = texts.flatMap((r) =>
    r.status === "fulfilled"
      ? parseDoc(r.value.text).items.map((it) => {
          const title = `${it.item ? `§${it.item} ` : ""}${it.heading}`;
          return {
            id: `${r.value.id}#${it.item || it.heading}`,
            title,
            detail: snippet(it.body, ts),
            meta: `${r.value.title} · v${r.value.version}`,
            href: `/documentos/${r.value.id}${it.item ? `#item-${it.item}` : ""}`,
            s: score(ts, title, it.body),
          };
        })
      : [],
  );
  const whole = docs.map((d) => ({
    id: d.id,
    title: d.title,
    detail: d.filename,
    meta: `v${d.version} · desde ${dateBR(d.validFrom)}`,
    href: `/documentos/${d.id}`,
    badge: docBadge(d),
    s: rankOf(score(ts, d.title, `v${d.version}`, d.version, d.filename)),
  }));
  // O documento inteiro antes dos itens dele; o total conta os dois
  return { layers: [whole, items] };
};

const SOURCES: Record<SearchKind, Source> = {
  handoff: handoffs,
  interaction: interactions,
  incident: incidents,
  document: documents,
};

/**
 * A API busca em todo o registro (?q=); aqui só se ordena e se agrupa o que ela devolveu.
 * Cada lista falha sozinha: uma fora do ar vira aviso no grupo, não derruba a busca.
 */
export async function searchConsole(query: string): Promise<SearchGroup[]> {
  const ts = terms(query);
  const kinds = Object.keys(SOURCES) as SearchKind[];
  const settled = await Promise.allSettled(
    kinds.map((k) => SOURCES[k](query, ts)),
  );
  // Nenhuma lista respondeu: é erro, não "nada encontrado"
  if (settled.every((r) => r.status === "rejected"))
    throw new Error("Nenhuma lista respondeu.");
  return kinds.map((kind, i) => {
    const r = settled[i];
    if (r.status === "rejected")
      return { kind, label: LABEL[kind], hits: [], total: 0, failed: true };
    const { hits, total } = topHits(r.value.layers, MAX_PER_GROUP);
    return {
      kind,
      label: LABEL[kind],
      hits: hits.map(({ s: _, ...hit }) => hit),
      total: r.value.total ?? total,
      failed: false,
    };
  });
}
