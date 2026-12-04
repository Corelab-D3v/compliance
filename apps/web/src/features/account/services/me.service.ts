import "server-only";
import { z } from "zod";
import {
  conversationListSchema,
  conversationSchema,
} from "@/features/assistant/types";
import { apiFetch } from "@/lib/api-client";
import { myMemorySchema } from "../types";

export function listMyConversations(page = 1, limit = 20) {
  return apiFetch(
    `/me/conversation?page=${page}&limit=${limit}`,
    conversationListSchema,
  );
}

export function getMyConversation(id: string) {
  return apiFetch(`/me/conversation/${id}`, conversationSchema);
}

export function exportMe() {
  return apiFetch("/me/export", z.record(z.string(), z.unknown()));
}

export function getMyMemory() {
  return apiFetch("/me/memory", myMemorySchema);
}
