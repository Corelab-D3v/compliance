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

export function listAttachments(id: string) {
  return apiFetch(
    `/handoff/${id}/attachment`,
    attachmentListSchema,
    env.INTERNAL_API_KEY
      ? { headers: { "x-internal-key": env.INTERNAL_API_KEY } }
      : undefined,
  );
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
