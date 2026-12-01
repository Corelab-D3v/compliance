import "server-only";
import { headers } from "next/headers";
import type { z } from "zod";
import { visitorIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { sessionAuthorization } from "@/lib/session";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Assinatura de toda chamada do servidor à API: a chave interna, o IP do visitante e, se a pessoa
 * fez login, o ID token dela (Authorization), vindo do cookie da sessão (lib/session.ts).
 * Sem o IP a API conta todos os visitantes num balde só (o IP do servidor do site) e devolve 429.
 */
export async function apiHeaders(): Promise<Record<string, string>> {
  const [requestHeaders, authorization] = await Promise.all([
    headers(),
    sessionAuthorization(),
  ]);
  const ip = visitorIp(requestHeaders);
  return {
    ...(env.INTERNAL_API_KEY && { "x-internal-key": env.INTERNAL_API_KEY }),
    ...(env.INTERNAL_API_KEY && ip && { "x-client-ip": ip }),
    ...(authorization && { authorization }),
  };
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
