"use server";

import { z } from "zod";
import { handoffListSchema } from "@/features/handoffs/types";
import { apiFetch } from "@/lib/api-client";
import { protocolOf } from "@/lib/documents";

/** Protocolo do encaminhamento que a pergunta acabou de abrir (a API cria ao registrar a resposta). */
// Pelo id da resposta: a API pública não devolve conversationId a quem não é admin
export async function findProtocol(
  interactionId: string,
): Promise<{ id: string; protocol: string } | null> {
  if (!z.uuid().safeParse(interactionId).success) return null;
  try {
    const { data } = await apiFetch(
      "/handoff?limit=30&status=pending",
      handoffListSchema,
    );
    const h = data.find((x) => x.interaction.id === interactionId);
    return h ? { id: h.id, protocol: protocolOf(h.id) } : null;
  } catch {
    return null;
  }
}
