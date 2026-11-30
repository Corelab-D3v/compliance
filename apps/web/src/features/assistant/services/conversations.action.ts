"use server";

import { z } from "zod";
import type { Conversation, ConversationList } from "../types";
import { getConversation, listConversations } from "./conversations.service";

export async function loadConversations(
  page: number,
): Promise<ConversationList | null> {
  const p = z.number().int().min(1).safeParse(page);
  if (!p.success) return null;
  try {
    return await listConversations(p.data);
  } catch {
    return null;
  }
}

export async function loadConversation(
  id: string,
): Promise<Conversation | null> {
  if (!z.uuid().safeParse(id).success) return null;
  try {
    return await getConversation(id);
  } catch {
    return null;
  }
}
