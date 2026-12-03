import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { conversationListSchema, conversationSchema } from "../types";

export function listConversations(page = 1, limit = 20) {
  return apiGetCached(
    `/conversation?page=${page}&limit=${limit}`,
    conversationListSchema,
    { life: "live", tags: ["interactions"] },
  );
}

export function getConversation(id: string) {
  return apiGetCached(`/conversation/${id}`, conversationSchema, {
    life: "live",
    tags: ["interactions"],
  });
}
