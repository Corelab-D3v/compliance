import "server-only";
import type { z } from "zod";
import { env } from "@/lib/env";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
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
    headers: { "Content-Type": "application/json", ...init?.headers },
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
