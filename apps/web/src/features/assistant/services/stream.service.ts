import "server-only";
import { visitorIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { sessionAuthorization, sessionState } from "@/lib/session";
import { askInputSchema } from "../types";

export async function proxyQuestionStream(request: Request) {
  const parsed = askInputSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!parsed.success) {
    return Response.json(
      { message: parsed.error.issues[0]?.message ?? "Pergunta inválida." },
      { status: 400 },
    );
  }
  // Logada com o token vencido: sem ele a pergunta ficaria anônima (fora do histórico dela).
  // 401 faz o cliente renovar o token e repetir (withSession)
  if ((await sessionState()) === "stale")
    return Response.json(
      { message: "Sua sessão expirou. Entre de novo." },
      { status: 401 },
    );
  const clientIp = visitorIp(request.headers);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Accept: "text/event-stream",
  };
  if (env.INTERNAL_API_KEY && clientIp) {
    headers["x-internal-key"] = env.INTERNAL_API_KEY;
    headers["x-client-ip"] = clientIp;
  }
  // Logado: o assistente repassa à API, que liga a interação ao uid
  const authorization = await sessionAuthorization();
  if (authorization) headers.authorization = authorization;
  let upstream: Response;
  try {
    upstream = await fetch(new URL("/question/stream", env.ASSISTANT_URL), {
      method: "POST",
      headers,
      body: JSON.stringify(parsed.data),
      signal: request.signal,
    });
  } catch {
    return Response.json(
      { message: "Não consegui falar com o assistente agora." },
      { status: 502 },
    );
  }
  if (!upstream.ok || !upstream.body) {
    const body: unknown = await upstream.json().catch(() => null);
    const message =
      upstream.status === 429
        ? "Muitas perguntas em sequência. Espere um minuto e tente de novo."
        : body && typeof body === "object" && "message" in body
          ? String(body.message)
          : "Não consegui falar com o assistente agora.";
    return Response.json({ message }, { status: upstream.status });
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "X-Accel-Buffering": "no",
    },
  });
}
