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

const interactionListSchema = z.object({ data: z.array(interactionSchema) });

export function listHandoffs(status?: HandoffStatus, limit = 50) {
  const query = new URLSearchParams({ limit: String(limit) });
  if (status) query.set("status", status);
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
  const { data } = await apiGetCached(
    `/interaction?limit=${limit}`,
    interactionListSchema,
    { life: "live", tags: ["interactions"] },
  );
  return data;
}
