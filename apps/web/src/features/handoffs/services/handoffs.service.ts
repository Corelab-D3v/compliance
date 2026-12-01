import "server-only";
import { z } from "zod";
import { apiFetch } from "@/lib/api-client";
import { env } from "@/lib/env";
import {
  attachmentListSchema,
  type HandoffStatus,
  handoffListSchema,
  handoffSchema,
  interactionSchema,
  statsSchema,
} from "../types";

const interactionListSchema = z.object({ data: z.array(interactionSchema) });

export function listHandoffs(status?: HandoffStatus) {
  const query = new URLSearchParams({ limit: "50" });
  if (status) query.set("status", status);
  return apiFetch(`/handoff?${query}`, handoffListSchema);
}

export function getHandoff(id: string) {
  return apiFetch(`/handoff/${id}`, handoffSchema);
}

/** Com a chave interna (só no servidor), a lista traz também os arquivos que o visitante enviou na conversa. */
export function listAttachments(id: string) {
  return apiFetch(`/handoff/${id}/attachment`, attachmentListSchema, {
    headers: env.INTERNAL_API_KEY
      ? { "x-internal-key": env.INTERNAL_API_KEY }
      : undefined,
  });
}

export function getStats() {
  return apiFetch("/interaction/stats", statsSchema);
}

/** As perguntas mais recentes feitas à Lina (com ação, fontes e tempo de resposta). */
export async function listInteractions(limit = 100) {
  const { data } = await apiFetch(
    `/interaction?limit=${limit}`,
    interactionListSchema,
  );
  return data;
}
