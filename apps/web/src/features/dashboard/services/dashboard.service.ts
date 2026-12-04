import "server-only";
import { listDocuments } from "@/features/documents/services/documents.service";
import {
  getStats,
  listHandoffs,
  listInteractions,
} from "@/features/handoffs/services/handoffs.service";
import {
  countIncidents,
  listIncidents,
} from "@/features/security/services/incidents.service";
import { evaluationHistory } from "@/features/transparency/services/transparency.service";

/** Tudo que o início mostra, buscado em paralelo. Falha (429, queda) vai para a tela de erro: nunca vira zero. */
export async function loadDashboard() {
  const [
    docs,
    interactions,
    stats,
    history,
    pending,
    incidents,
    openIncidents,
  ] = await Promise.all([
    listDocuments(),
    listInteractions(100),
    getStats(),
    evaluationHistory(),
    listHandoffs("pending").then((r) => r.data),
    listIncidents(),
    countIncidents("open"),
  ]);
  return {
    docs,
    interactions,
    stats,
    history: history.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)),
    pending,
    incidents,
    openIncidents,
  };
}

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
