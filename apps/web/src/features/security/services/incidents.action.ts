"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { ApiError, apiFetch, teamActionError } from "@/lib/api-client";
import { incidentSchema, incidentStatusSchema } from "../types";

export type IncidentActionState =
  | { status: "idle" }
  | { status: "error"; message: string; login?: true }
  | { status: "success"; message: string };

const MSG = {
  open: "Ocorrência reaberta.",
  acknowledged: "Você assumiu a análise.",
  resolved: "Ocorrência encerrada no livro.",
} as const;

export async function updateIncident(
  _prev: IncidentActionState,
  formData: FormData,
): Promise<IncidentActionState> {
  const parsed = z
    .object({ id: z.uuid(), status: incidentStatusSchema })
    .safeParse({
      id: formData.get("id"),
      status: formData.get("status"),
    });
  if (!parsed.success) return { status: "error", message: "Dados inválidos." };
  const { id, status } = parsed.data;
  try {
    await apiFetch(`/incident/${id}`, incidentSchema, {
      method: "PATCH",
      body: JSON.stringify({ status }),
    });
    updateTag("incidents");
    return { status: "success", message: MSG[status] };
  } catch (error) {
    if (!(error instanceof ApiError))
      return { status: "error", message: "Não consegui salvar agora." };
    return {
      status: "error",
      ...(teamActionError(error.status, "mudar o status") ?? {
        message: error.message,
      }),
    };
  }
}
