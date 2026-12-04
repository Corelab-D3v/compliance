import "server-only";
import { apiGetCached } from "@/lib/api-client";
import {
  type IncidentStatus,
  incidentListSchema,
  incidentSchema,
} from "../types";

const LIVE = { life: "live" as const, tags: ["incidents"] };

/** Os 50 mais recentes, de todas as situações (visão geral, gráfico e páginas públicas). */
export async function listIncidents() {
  const { data } = await apiGetCached(
    "/incident?limit=50",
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
}) {
  const q = new URLSearchParams({
    page: String(p.page ?? 1),
    limit: String(p.limit ?? 20),
  });
  if (p.status) q.set("status", p.status);
  if (p.q) q.set("q", p.q);
  return apiGetCached(`/incident?${q}`, incidentListSchema, LIVE);
}

/** Total de uma situação sem trazer a lista. */
export async function countIncidents(status: IncidentStatus) {
  return (await listIncidentPage({ status, limit: 1 })).meta.total;
}

/** O id vem da URL: quem chama valida como uuid antes. */
export function getIncident(id: string) {
  return apiGetCached(`/incident/${id}`, incidentSchema, LIVE);
}
