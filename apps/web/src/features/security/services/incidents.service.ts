import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { type DayRange, rangeApi } from "@/lib/day-range";
import {
  type IncidentStatus,
  incidentListSchema,
  incidentSchema,
} from "../types";

const LIVE = { life: "live" as const, tags: ["incidents"] };

/** Os 50 mais recentes, de todas as situações (visão geral, gráfico e páginas públicas); `range`: só os do período. */
export async function listIncidents(range?: DayRange) {
  const { data } = await apiGetCached(
    `/incident?${new URLSearchParams({ limit: "50", ...rangeApi(range) })}`,
    incidentListSchema,
    LIVE,
  );
  return data;
}

/** Uma página filtrada na API: a lista da tela de Segurança e as contagens (meta.total). */
export function listIncidentPage(p: {
  status?: IncidentStatus;
  page?: number;
  limit?: number;
  /** Busca na API: regra, resumo e IP mascarado. */
  q?: string;
  range?: DayRange;
}) {
  const q = new URLSearchParams({
    page: String(p.page ?? 1),
    limit: String(p.limit ?? 20),
    ...rangeApi(p.range),
  });
  if (p.status) q.set("status", p.status);
  if (p.q) q.set("q", p.q);
  return apiGetCached(`/incident?${q}`, incidentListSchema, LIVE);
}

/** Total de uma situação (no período, se houver) sem trazer a lista. */
export async function countIncidents(status: IncidentStatus, range?: DayRange) {
  return (await listIncidentPage({ status, limit: 1, range })).meta.total;
}

/** O id vem da URL: quem chama valida como uuid antes. */
export function getIncident(id: string) {
  return apiGetCached(`/incident/${id}`, incidentSchema, LIVE);
}
