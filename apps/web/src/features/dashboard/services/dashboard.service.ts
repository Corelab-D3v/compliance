import "server-only";
import { listDocuments } from "@/features/documents/services/documents.service";
import {
  getStats,
  listHandoffs,
  listInteractions,
} from "@/features/handoffs/services/handoffs.service";
import { listIncidents } from "@/features/security/services/incidents.service";
import { evaluationHistory } from "@/features/transparency/services/transparency.service";

/** Tudo que o início mostra, buscado em paralelo; cada parte pode faltar sem derrubar a página. */
export async function loadDashboard() {
  const [docs, interactions, stats, history, pending, incidents] =
    await Promise.all([
      listDocuments().catch(() => []),
      listInteractions(100).catch(() => []),
      getStats().catch(() => null),
      evaluationHistory().catch(() => []),
      listHandoffs("pending")
        .then((r) => r.data)
        .catch(() => []),
      listIncidents().catch(() => []),
    ]);
  return {
    docs,
    interactions,
    stats,
    history: history.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt)),
    pending,
    incidents,
  };
}

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
