"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { ApiError, apiFetch, apiHeaders } from "@/lib/api-client";
import { env } from "@/lib/env";
import { handoffSchema } from "../types";

export type ActionState =
  | { status: "idle" }
  | { status: "error"; message: string }
  | { status: "success"; message: string };

const updateSchema = z.object({
  id: z.uuid(),
  status: z.enum(["pending", "in_progress", "resolved"]),
  resolution: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined),
    z.string().max(5000).optional(),
  ),
});

export async function updateHandoff(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = updateSchema.safeParse({
    id: formData.get("id"),
    status: formData.get("status"),
    resolution: formData.get("resolution"),
  });
  if (!parsed.success) return { status: "error", message: "Dados inválidos." };
  const { id, ...body } = parsed.data;
  if (body.status === "resolved" && !body.resolution) {
    return {
      status: "error",
      message: "Escreva a resposta que a pessoa vai receber antes de resolver.",
    };
  }
  try {
    await apiFetch(`/handoff/${id}`, handoffSchema, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
    updateTag("handoffs");
    updateTag("interactions");
    return {
      status: "success",
      message:
        body.status === "resolved"
          ? "Resolvido. A resposta ficou registrada no protocolo."
          : "Você assumiu este encaminhamento.",
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof ApiError
          ? error.message
          : "Não consegui salvar agora.",
    };
  }
}

export async function uploadAttachment(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  const file = formData.get("file");
  if (!z.uuid().safeParse(id).success || !(file instanceof File) || !file.size)
    return { status: "error", message: "Escolha uma imagem ou um PDF." };
  const body = new FormData();
  body.set("file", file, file.name);
  try {
    const res = await fetch(new URL(`/handoff/${id}/attachment`, env.API_URL), {
      method: "POST",
      body,
      headers: await apiHeaders(),
    });
    if (!res.ok) {
      const json: unknown = await res.json().catch(() => null);
      return {
        status: "error",
        message:
          json && typeof json === "object" && "message" in json
            ? String(json.message)
            : "Arquivo recusado.",
      };
    }
    updateTag("handoffs");
    updateTag("interactions");
    return { status: "success", message: "Anexo verificado e guardado." };
  } catch {
    return { status: "error", message: "Não consegui enviar agora." };
  }
}
