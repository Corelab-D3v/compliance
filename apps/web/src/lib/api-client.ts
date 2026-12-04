import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { headers } from "next/headers";
import type { z } from "zod";
import { visitorIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { sessionAuthorization, sessionState } from "@/lib/session";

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

/**
 * Recusa das ações da equipe (rotas de admin), com o mesmo texto em toda tela:
 * 401 pede login de novo, 403 repete a regra da API. Outros status: undefined (quem chama decide).
 */
export function teamActionError(
  status: number,
  action: string,
): { message: string; login?: true } | undefined {
  if (status === 401)
    return {
      message: `Sua sessão expirou. Entre de novo para ${action}.`,
      login: true,
    };
  if (status === 403)
    return { message: "Ação restrita à equipe de compliance." };
}

// Toda resposta da API passa pelo schema zod: o tipo vem do schema, não de um cast.
export async function apiFetch<T extends z.ZodType>(
  path: string,
  schema: T,
  init?: RequestInit,
  baseUrl: string = env.API_URL,
): Promise<z.infer<T>> {
  // Token vencido não vai à API (lá o 401 conta como força bruta). O que exige login (/me, escritas
  // da equipe na API) ou grava em nome da pessoa (/question) devolve 401 aqui, e o cliente renova o
  // token e repete (withSession). O resto segue anônimo.
  const needsLogin =
    path.startsWith("/me") ||
    path === "/question" ||
    ((init?.method ?? "GET") !== "GET" && baseUrl === env.API_URL);
  if (needsLogin && (await sessionState()) === "stale")
    throw new ApiError(401, "Sua sessão expirou. Entre de novo.");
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

// "max": dado imutável (relatório e comparação de rodadas por id)
type Life = "minutes" | "hours" | "max" | "live";
type Raw =
  | { ok: true; body: unknown }
  | { ok: false; status: number; message: string };

const LIVE = { stale: 30, revalidate: 10, expire: 600 };

async function cachedGet(
  url: string,
  life: Life,
  tags: string[],
): Promise<Raw> {
  "use cache";
  cacheTag(...tags);
  let raw: Raw;
  try {
    const res = await fetch(url, {
      headers: {
        ...(env.INTERNAL_API_KEY && { "x-internal-key": env.INTERNAL_API_KEY }),
      },
    });
    const body: unknown = await res.json().catch(() => null);
    raw = res.ok
      ? { ok: true, body }
      : {
          ok: false,
          status: res.status,
          message:
            body && typeof body === "object" && "message" in body
              ? String(body.message)
              : res.statusText,
        };
  } catch {
    raw = { ok: false, status: 503, message: "Serviço fora do ar." };
  }
  const keep = raw.ok || raw.status === 404 || raw.status === 400;
  if (!keep) cacheLife("seconds");
  else if (life === "live") cacheLife(LIVE);
  else if (life === "hours") cacheLife("hours");
  else if (life === "max") cacheLife("max");
  else cacheLife("minutes");
  return raw;
}

export async function apiGetCached<T extends z.ZodType>(
  path: string,
  schema: T,
  opts: { life: Life; tags: string[]; baseUrl?: string },
): Promise<z.infer<T>> {
  const r = await cachedGet(
    new URL(path, opts.baseUrl ?? env.API_URL).toString(),
    opts.life,
    opts.tags,
  );
  if (!r.ok) throw new ApiError(r.status, r.message);
  return schema.parse(r.body);
}
