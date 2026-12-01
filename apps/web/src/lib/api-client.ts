import "server-only";
import { headers } from "next/headers";
import type { z } from "zod";
import { visitorIp } from "@/lib/client-ip";
import { env } from "@/lib/env";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Assinatura de toda chamada do servidor à API: a chave interna e o IP do visitante.
 * Sem isso a API conta todos os visitantes num balde só (o IP do servidor do site) e devolve 429.
 */
export async function apiHeaders(): Promise<Record<string, string>> {
  if (!env.INTERNAL_API_KEY) return {};
  const ip = visitorIp(await headers());
  return ip
    ? { "x-internal-key": env.INTERNAL_API_KEY, "x-client-ip": ip }
    : { "x-internal-key": env.INTERNAL_API_KEY };
}

/** Para `.catch`: id inválido (400) ou inexistente (404) vira null; limite (429) e queda sobem para a tela de erro. */
export function nullIfNotFound(error: unknown): null {
  if (
    error instanceof ApiError &&
    (error.status === 400 || error.status === 404)
  )
    return null;
  throw error;
}

// Toda resposta da API passa pelo schema zod: o tipo vem do schema, não de um cast.
export async function apiFetch<T extends z.ZodType>(
  path: string,
  schema: T,
  init?: RequestInit,
  baseUrl: string = env.API_URL,
): Promise<z.infer<T>> {
  const res = await fetch(new URL(path, baseUrl), {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(await apiHeaders()),
      ...init?.headers,
    },
  });
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const message =
      body && typeof body === "object" && "message" in body
        ? String(body.message)
        : res.statusText;
    throw new ApiError(res.status, message);
  }
  return schema.parse(body);
}
