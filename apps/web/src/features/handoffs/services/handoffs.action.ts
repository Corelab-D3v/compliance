"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { handoffDecisionSchema } from "@/features/assistant/types";
import {
  ApiError,
  apiFetch,
  apiHeaders,
  teamActionError,
} from "@/lib/api-client";
import { env } from "@/lib/env";
import { DECISION } from "../lib/decision";
import { handoffSchema } from "../types";

export type ActionState =
  | { status: "idle" }
  | { status: "error"; message: string; login?: true }
  | { status: "success"; message: string };

const updateSchema = z.object({
  id: z.uuid(),
  status: z.enum(["pending", "in_progress", "resolved"]),
  resolution: z.preprocess(
    (v) => (typeof v === "string" && v.trim() ? v.trim() : undefined),
    z.string().max(5000).optional(),
  ),
  decision: z.preprocess(
    (v) => (typeof v === "string" && v ? v : undefined),
    handoffDecisionSchema.optional(),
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
    decision: formData.get("decision"),
  });
  if (!parsed.success) return { status: "error", message: "Dados inválidos." };
  const { id, decision, ...rest } = parsed.data;
  // A API só aceita a decisão ao resolver ("Assumir" manda o mesmo form)
  const body = {
    ...rest,
    ...(rest.status === "resolved" && decision && { decision }),
  };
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
          ? body.decision
            ? DECISION[body.decision].done
            : "Resolvido. A resposta ficou registrada no protocolo."
          : "Você assumiu este encaminhamento.",
    };
  } catch (error) {
    if (!(error instanceof ApiError))
      return { status: "error", message: "Não consegui salvar agora." };
    return {
      status: "error",
      ...(teamActionError(error.status, "responder e resolver") ?? {
        message: error.message,
      }),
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
      const denied = teamActionError(res.status, "anexar arquivos");
      if (denied) return { status: "error", ...denied };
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
