import "server-only";
import { z } from "zod";
import { apiGetCached } from "@/lib/api-client";
import {
  attachmentListSchema,
  type HandoffStatus,
  handoffListSchema,
  handoffSchema,
  interactionSchema,
  statsSchema,
} from "../types";

const interactionListSchema = z.object({
  data: z.array(interactionSchema),
  meta: z.object({ total: z.number() }),
});

/** `q`: busca por texto feita na API (pergunta, resposta e resolução). */
export function listHandoffs(status?: HandoffStatus, limit = 50, q?: string) {
  const query = new URLSearchParams({ limit: String(limit) });
  if (status) query.set("status", status);
  if (q) query.set("q", q);
  return apiGetCached(`/handoff?${query}`, handoffListSchema, {
    life: "live",
    tags: ["handoffs"],
  });
}

export function getHandoff(id: string) {
  return apiGetCached(`/handoff/${id}`, handoffSchema, {
    life: "live",
    tags: ["handoffs"],
  });
}

/** Com a chave interna (só no servidor), a lista traz também os arquivos que o visitante enviou na conversa. */
export function listAttachments(id: string) {
  return apiGetCached(`/handoff/${id}/attachment`, attachmentListSchema, {
    life: "live",
    tags: ["handoffs"],
  });
}

export function getStats() {
  return apiGetCached("/interaction/stats", statsSchema, {
    life: "live",
    tags: ["interactions"],
  });
}

/** As perguntas mais recentes feitas à Lina (com ação, fontes e tempo de resposta). */
export async function listInteractions(limit = 100) {
  return (await listInteractionPage({ limit })).data;
}

/** Uma página com o total; `q` busca na pergunta e na resposta (na API). */
export function listInteractionPage(p: { limit?: number; q?: string }) {
  const query = new URLSearchParams({ limit: String(p.limit ?? 100) });
  if (p.q) query.set("q", p.q);
  return apiGetCached(`/interaction?${query}`, interactionListSchema, {
    life: "live",
    tags: ["interactions"],
  });
}
