"use server";

import { z } from "zod";
import { ApiError, apiFetch } from "@/lib/api-client";
import { hasSession } from "@/lib/session";
import { memoryDeletedSchema } from "../types";

type Failure = { ok: false; message: string; login?: true };

const EXPIRED: Failure = {
  ok: false,
  message: "Sua sessão expirou. Entre de novo.",
  login: true,
};

async function run<T>(call: () => Promise<T>, failed: string) {
  if (!(await hasSession())) return EXPIRED;
  try {
    return { ok: true as const, ...(await call()) };
  } catch (e) {
    return e instanceof ApiError && e.status === 401
      ? EXPIRED
      : ({ ok: false, message: failed } satisfies Failure);
  }
}

/** Liga ou desliga. Desligar apaga tudo antes (na API); se falhar, continua ligada. */
export async function setMemoryEnabled(enabled: boolean) {
  return run(
    () =>
      apiFetch("/me/memory", z.object({ enabled: z.boolean() }), {
        method: "PUT",
        body: JSON.stringify({ enabled: enabled === true }),
      }),
    enabled
      ? "Não consegui ligar a memória agora. Tente em instantes."
      : "Não consegui desligar agora. Nada foi apagado; tente em instantes.",
  );
}

export async function deleteMemory(id: string) {
  if (!z.uuid().safeParse(id).success)
    return { ok: false, message: "Memória inválida." } satisfies Failure;
  return run(
    () =>
      apiFetch(`/me/memory/${id}`, memoryDeletedSchema, { method: "DELETE" }),
    "Não consegui apagar agora. Tente em instantes.",
  );
}

export async function deleteAllMemories() {
  return run(
    () => apiFetch("/me/memory", memoryDeletedSchema, { method: "DELETE" }),
    "Não consegui apagar agora. Nada foi apagado; tente em instantes.",
  );
}
