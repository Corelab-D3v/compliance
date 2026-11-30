import "server-only";

/** Último IP do X-Forwarded-For: o que o proxy do Coolify acrescentou (o primeiro o visitante pode forjar). */
export function visitorIp(headers: Headers): string | undefined {
  return headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() || undefined;
}
