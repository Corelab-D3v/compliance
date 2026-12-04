"use server";

import { z } from "zod";
import { handoffListSchema } from "@/features/handoffs/types";
import { apiFetch } from "@/lib/api-client";
import { protocolOf } from "@/lib/documents";

/** Protocolo do encaminhamento que a pergunta acabou de abrir (a API cria ao registrar a resposta). */
export async function findProtocol(
  conversationId: string,
  question: string,
): Promise<{ id: string; protocol: string } | null> {
  if (!z.uuid().safeParse(conversationId).success) return null;
  try {
    const { data } = await apiFetch(
      "/handoff?limit=30&status=pending",
      handoffListSchema,
    );
    const h = data.find(
      (x) =>
        x.interaction.conversationId === conversationId &&
        x.interaction.question === question,
    );
    return h ? { id: h.id, protocol: protocolOf(h.id) } : null;
  } catch {
    return null;
  }
}
