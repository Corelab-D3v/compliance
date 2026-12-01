"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { env } from "@/lib/env";
import { endConversationSchema, visitorFileSchema } from "../types";

export type UploadResult = { ok: true } | { ok: false; message: string };
export type EndResult =
  | { ok: true; deleted: number; keptForHandoff: number }
  | { ok: false; message: string };

async function visitorHeaders() {
  if (!env.INTERNAL_API_KEY) return null;
  const ip = (await headers())
    .get("x-forwarded-for")
    ?.split(",")
    .at(-1)
    ?.trim();
  return {
    "x-internal-key": env.INTERNAL_API_KEY,
    ...(ip ? { "x-client-ip": ip } : {}),
  };
}

async function apiMessage(res: Response) {
  const body: unknown = await res.json().catch(() => null);
  return body && typeof body === "object" && "message" in body
    ? String(body.message)
    : null;
}

const OFF = "O envio de arquivos não está ligado neste ambiente.";

export async function uploadVisitorFile(
  formData: FormData,
): Promise<UploadResult> {
  const id = String(formData.get("conversationId") ?? "");
  const file = formData.get("file");
  if (!z.uuid().safeParse(id).success || !(file instanceof File) || !file.size)
    return { ok: false, message: "Arquivo inválido." };
  const auth = await visitorHeaders();
  if (!auth) return { ok: false, message: OFF };
  const body = new FormData();
  body.set("file", file, file.name);
  try {
    const res = await fetch(
      new URL(`/conversation/${id}/attachment`, env.API_URL),
      { method: "POST", headers: auth, body },
    );
    if (res.ok) {
      visitorFileSchema.parse(await res.json());
      return { ok: true };
    }
    const msg = await apiMessage(res);
    const byStatus: Record<number, string> = {
      401: OFF,
      404: "Faça uma pergunta antes: a conversa só aceita arquivos depois da primeira resposta.",
      413: "Arquivo grande demais.",
      429: "Muitos envios em pouco tempo. Espere um minuto e tente de novo.",
      503: "O armazenamento de arquivos está fora do ar agora.",
    };
    return {
      ok: false,
      message: byStatus[res.status] ?? msg ?? "Arquivo recusado.",
    };
  } catch {
    return { ok: false, message: "Não consegui enviar agora." };
  }
}

export async function endVisitorConversation(id: string): Promise<EndResult> {
  if (!z.uuid().safeParse(id).success)
    return { ok: false, message: "Conversa inválida." };
  const auth = await visitorHeaders();
  if (!auth) return { ok: false, message: OFF };
  try {
    const res = await fetch(new URL(`/conversation/${id}/end`, env.API_URL), {
      method: "POST",
      headers: auth,
    });
    if (!res.ok)
      return {
        ok: false,
        message: (await apiMessage(res)) ?? "Não consegui encerrar agora.",
      };
    const r = endConversationSchema.parse(await res.json());
    return { ok: true, deleted: r.deleted, keptForHandoff: r.keptForHandoff };
  } catch {
    return { ok: false, message: "Não consegui encerrar agora." };
  }
}
