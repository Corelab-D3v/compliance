import "server-only";
import { apiFetch } from "@/lib/api-client";
import { conversationSchema } from "../types";

// Sem listagem aqui: GET /conversation (todas as conversas) é da equipe. O chat público lê só por id.
// apiFetch e não cache: leva o IP do visitante (limite por pessoa) e não guarda o 404 da conversa recém-criada.
export function getConversation(id: string) {
  return apiFetch(`/conversation/${id}`, conversationSchema);
}
