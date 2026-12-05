import "server-only";
import { z } from "zod";
import { apiGetCached } from "@/lib/api-client";
import { type DayRange, rangeApi } from "@/lib/day-range";
import {
  attachmentListSchema,
  type HandoffKind,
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

/** `q`: busca por texto feita na API (pergunta, resposta e resolução); `range`: dias de chegada; `kind`: motivo. */
export function listHandoffs(
  status?: HandoffStatus,
  limit = 50,
  q?: string,
  range?: DayRange,
  kind?: HandoffKind,
) {
  const query = new URLSearchParams({
    limit: String(limit),
    ...rangeApi(range),
  });
  if (status) query.set("status", status);
  if (q) query.set("q", q);
  if (kind) query.set("kind", kind);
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

/** Total de uma situação da fila (no período, se houver) sem trazer a lista. */
export async function countHandoffs(status: HandoffStatus, range?: DayRange) {
  return (await listHandoffs(status, 1, undefined, range)).meta.total;
}

/** `range`: as contagens por decisão ficam no período (a fila por situação, não). */
export function getStats(range?: DayRange) {
  const q = new URLSearchParams(rangeApi(range));
  return apiGetCached(
    `/interaction/stats${q.size ? `?${q}` : ""}`,
    statsSchema,
    {
      life: "live",
      tags: ["interactions"],
    },
  );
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
