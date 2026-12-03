"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { ApiError, apiFetch } from "@/lib/api-client";
import { documentSchema } from "../types";

export type StatusResult = { ok: true } | { ok: false; message: string };

export async function setDocumentActive(
  id: string,
  active: boolean,
): Promise<StatusResult> {
  if (!z.uuid().safeParse(id).success) {
    return { ok: false, message: "Documento inválido." };
  }
  try {
    await apiFetch(`/document/${id}`, documentSchema, {
      method: "PATCH",
      body: JSON.stringify({ active }),
    });
    updateTag("documents");
    updateTag("graph");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof ApiError
          ? error.message
          : "Não consegui salvar agora.",
    };
  }
}
