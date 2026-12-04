"use server";

import { z } from "zod";
import {
  getMyConversation,
  listMyConversations,
} from "@/features/account/services/me.service";
import { nullIfNotFound } from "@/lib/api-client";
import { hasSession } from "@/lib/session";
import { LOCAL_LIMIT } from "../lib/local-history";
import type {
  Conversation,
  ConversationList,
  ConversationSummary,
} from "../types";
import { getConversation } from "./conversations.service";

// Por página, para o visitante sem login: cada id é um GET na API e conta no limite por IP
const PAGE = 10;

const summary = (c: Conversation): ConversationSummary => ({
  id: c.id,
  startedAt: c.startedAt,
  lastAt: c.lastAt,
  turns: c.turns.length,
  firstQuestion: c.turns[0]?.question ?? "",
  clientIp: null,
});

/**
 * Histórico do chat público. Logado: só as conversas da pessoa (GET /me/conversation).
 * Sem login: só os ids que o próprio navegador criou (`localIds`), lidos um a um.
 * Nunca GET /conversation sem filtro: essa lista é de todos os visitantes.
 */
export async function loadHistory(
  page: number,
  localIds: string[],
): Promise<ConversationList | null> {
  const p = z.number().int().min(1).safeParse(page);
  if (!p.success) return null;
  try {
    if (await hasSession()) return await listMyConversations(p.data);
    const ids = z.array(z.uuid()).max(LOCAL_LIMIT).safeParse(localIds);
    if (!ids.success) return null;
    const slice = [...new Set(ids.data)].slice(
      (p.data - 1) * PAGE,
      p.data * PAGE,
    );
    // 404 = ainda não gravada (o assistente grava depois da resposta) ou já apagada: fica de fora
    const found = await Promise.all(
      slice.map((id) => getConversation(id).catch(nullIfNotFound)),
    );
    const data = found
      .filter((c): c is Conversation => c !== null && c.turns.length > 0)
      .map(summary)
      .sort((a, b) => b.lastAt.localeCompare(a.lastAt));
    return {
      data,
      meta: {
        total: ids.data.length,
        page: p.data,
        totalPages: Math.max(1, Math.ceil(ids.data.length / PAGE)),
      },
    };
  } catch {
    return null;
  }
}

/** Abre uma conversa. Logado: só via /me (as trocas da própria pessoa). Sem login: pelo id. */
export async function loadConversation(
  id: string,
): Promise<Conversation | null> {
  if (!z.uuid().safeParse(id).success) return null;
  try {
    return (await hasSession())
      ? await getMyConversation(id)
      : await getConversation(id);
  } catch {
    return null;
  }
}
