import "server-only";
import { apiFetch } from "@/lib/api-client";
import { env } from "@/lib/env";
import { conversationListSchema, conversationSchema } from "../types";

const withKey = (): RequestInit | undefined =>
  env.INTERNAL_API_KEY
    ? { headers: { "x-internal-key": env.INTERNAL_API_KEY } }
    : undefined;

export function listConversations(page = 1, limit = 20) {
  return apiFetch(
    `/conversation?page=${page}&limit=${limit}`,
    conversationListSchema,
    withKey(),
  );
}

export function getConversation(id: string) {
  return apiFetch(`/conversation/${id}`, conversationSchema, withKey());
}
