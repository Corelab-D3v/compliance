import "server-only";
import { interactionSchema } from "@/features/handoffs/types";
import { apiGetCached } from "@/lib/api-client";
import { type AnswerAction, interactionPageSchema } from "../types";

const LIVE = { life: "live" as const, tags: ["interactions"] };

/** Respostas registradas, mais recentes primeiro, filtradas e paginadas na API. */
export function listInteractionPage(p: {
  action?: AnswerAction;
  page: number;
  limit: number;
}) {
  const q = new URLSearchParams({
    page: String(p.page),
    limit: String(p.limit),
  });
  if (p.action) q.set("action", p.action);
  return apiGetCached(`/interaction?${q}`, interactionPageSchema, LIVE);
}

/** O id vem da URL: quem chama valida como uuid antes. */
export function getInteraction(id: string) {
  return apiGetCached(`/interaction/${id}`, interactionSchema, LIVE);
}
