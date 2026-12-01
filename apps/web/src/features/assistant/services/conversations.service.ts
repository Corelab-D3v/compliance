import "server-only";
import { apiFetch } from "@/lib/api-client";
import { conversationListSchema, conversationSchema } from "../types";

export function listConversations(page = 1, limit = 20) {
  return apiFetch(
    `/conversation?page=${page}&limit=${limit}`,
    conversationListSchema,
  );
}

export function getConversation(id: string) {
  return apiFetch(`/conversation/${id}`, conversationSchema);
}
