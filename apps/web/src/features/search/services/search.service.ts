import "server-only";
import { DECISION } from "@/components/ui/decision-chip";
import {
  getDocument,
  listDocuments,
} from "@/features/documents/services/documents.service";
import type { OfficialDocument } from "@/features/documents/types";
import {
  listHandoffs,
  listInteractions,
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
  RECENT_LIMIT,
  type SearchGroup,
  type SearchHit,
  type SearchKind,
} from "../types";

type Scored = SearchHit & { s: number };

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

async function handoffs(ts: string[]): Promise<Scored[][]> {
  const { data } = await listHandoffs(undefined, RECENT_LIMIT);
  return [
    data.map((h) => {
      const question = cleanQuestion(h.interaction.question);
      return {
        id: h.id,
        title: question,
        detail: h.resolution ?? "",
        meta: when(h.createdAt),
        href: `/equipe/fila?status=${h.status}&id=${h.id}`,
        badge: HANDOFF[h.status],
        s: score(ts, question, HANDOFF[h.status].label, h.resolution ?? ""),
      };
    }),
  ];
}

async function interactions(ts: string[]): Promise<Scored[][]> {
  const data = await listInteractions(RECENT_LIMIT);
  return [
    data.map((it) => {
      const question = cleanQuestion(it.question);
      return {
        id: it.id,
        title: question,
        detail: "",
        meta: when(it.createdAt),
        href: `/equipe/respostas?id=${it.id}`,
        action: it.action,
        s: score(ts, question, DECISION[it.action].label),
      };
    }),
  ];
}

async function incidents(ts: string[]): Promise<Scored[][]> {
  const { data } = await listIncidentPage({ limit: RECENT_LIMIT });
  return [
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
        s: score(ts, rule, summary, ip, INCIDENT[x.status].label),
      };
    }),
  ];
}

const docBadge = (d: OfficialDocument): SearchHit["badge"] =>
  d.active
    ? { label: "Ativo", tone: "green" }
    : { label: "Desativado", tone: "gray" };

async function documents(ts: string[]): Promise<Scored[][]> {
  const docs = await listDocuments();
  // Os itens vêm do texto: só das versões ativas (as que a Lina usa). Cada texto fica em cache.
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
    s: score(ts, d.title, `v${d.version}`, d.version, d.filename),
  }));
  // O documento inteiro antes dos itens dele
  return [whole, items];
}

const SOURCES: Record<SearchKind, (ts: string[]) => Promise<Scored[][]>> = {
  handoff: handoffs,
  interaction: interactions,
  incident: incidents,
  document: documents,
};

/**
 * shortcut: busca só nas N mais recentes de cada lista (RECENT_LIMIT, o máximo por página da API);
 * criar ?q= na API se o volume crescer.
 * Cada lista falha sozinha: uma fora do ar vira aviso no grupo, não derruba a busca.
 */
export async function searchConsole(query: string): Promise<SearchGroup[]> {
  const ts = terms(query);
  const kinds = Object.keys(SOURCES) as SearchKind[];
  const settled = await Promise.allSettled(kinds.map((k) => SOURCES[k](ts)));
  // Nenhuma lista respondeu: é erro, não "nada encontrado"
  if (settled.every((r) => r.status === "rejected"))
    throw new Error("Nenhuma lista respondeu.");
  return kinds.map((kind, i) => {
    const r = settled[i];
    if (r.status === "rejected")
      return { kind, label: LABEL[kind], hits: [], total: 0, failed: true };
    const { hits, total } = topHits(r.value, MAX_PER_GROUP);
    return {
      kind,
      label: LABEL[kind],
      hits: hits.map(({ s: _, ...hit }) => hit),
      total,
      failed: false,
    };
  });
}
