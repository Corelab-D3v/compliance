"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { ApiError, apiFetch } from "@/lib/api-client";
import { env } from "@/lib/env";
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
      // A escrita do corpus oficial exige a chave interna
      headers: env.INTERNAL_API_KEY
        ? { "x-internal-key": env.INTERNAL_API_KEY }
        : undefined,
    });
    revalidatePath("/documentos");
    revalidatePath(`/documentos/${id}`);
    revalidatePath("/");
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
