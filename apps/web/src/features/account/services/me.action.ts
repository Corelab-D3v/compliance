"use server";

import { z } from "zod";
import type { conversationSchema } from "@/features/assistant/types";
import { ApiError, apiFetch } from "@/lib/api-client";
import { hasSession } from "@/lib/session";
import { getMyConversation } from "./me.service";

export async function loadMyConversation(id: string) {
  if (!z.uuid().safeParse(id).success || !(await hasSession())) return null;
  try {
    return await getMyConversation(id);
  } catch {
    return null;
  }
}

export async function deleteMyData(): Promise<
  | { ok: true; interactions: number; files: number }
  | { ok: false; message: string; login?: true }
> {
  if (!(await hasSession()))
    return { ok: false, message: "Sua sessão expirou. Entre de novo." };
  try {
    const r = await apiFetch(
      "/me",
      z.object({ interactions: z.number(), files: z.number() }),
      { method: "DELETE" },
    );
    return { ok: true, ...r };
  } catch (e) {
    const status = e instanceof ApiError ? e.status : 0;
    return status === 401
      ? {
          ok: false,
          message: "Sua sessão expirou. Entre de novo para apagar.",
          login: true,
        }
      : {
          ok: false,
          message:
            "Não consegui apagar agora. Nada foi apagado; tente em instantes.",
        };
  }
}

export type MyConversation = z.infer<typeof conversationSchema>;
