import "server-only";
import { ApiError, apiFetch } from "@/lib/api-client";
import { visitorIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { sessionAuthorization } from "@/lib/session";
import { interactionSchema, speechQuerySchema } from "../types";

// Mesmo teto do assistente (POST /speech): as respostas da Lina ficam bem abaixo
const SPEECH_MAX_CHARS = 1000;

const fail = (status: number, message: string) =>
  Response.json({ message }, { status });

/**
 * GET /api/speech?interactionId=<uuid> → audio/wav com a resposta lida pela Lina.
 * O texto sai da interação gravada na API (já validada pelo assistente), nunca do navegador:
 * ninguém consegue pôr uma frase arbitrária na voz dela nem gastar a cota com texto próprio.
 */
export async function speakInteraction(request: Request) {
  // Outro site embutindo <audio src> gastaria a cota com o visitante dele
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return fail(403, "Origem não permitida.");
  const parsed = speechQuerySchema.safeParse(
    Object.fromEntries(new URL(request.url).searchParams),
  );
  if (!parsed.success)
    return fail(
      400,
      "Informe só o id da resposta e, se quiser, a voz (isabela ou diego).",
    );
  // Sem a chave o assistente recusa (401): melhor dizer que a voz está desligada
  if (!env.INTERNAL_API_KEY)
    return fail(503, "A voz da Lina não está disponível agora.");
  // Chave + IP do visitante também na API: o limite e os eventos de segurança contam por visitante
  const headers: Record<string, string> = {
    "x-internal-key": env.INTERNAL_API_KEY,
  };
  const clientIp = visitorIp(request.headers);
  if (clientIp) headers["x-client-ip"] = clientIp;
  // Logado: API e assistente contam o limite pelo uid (o dobro), não pelo IP
  const authorization = await sessionAuthorization();
  if (authorization) headers.authorization = authorization;

  let answer: string;
  try {
    // Todas as ações têm texto da Lina (inclusive o encaminhamento); ação desconhecida falha no schema
    ({ answer } = await apiFetch(
      `/interaction/${parsed.data.interactionId}`,
      interactionSchema,
      { headers },
    ));
  } catch (error) {
    // 404 logo depois da resposta: a gravação na API ainda não terminou
    return error instanceof ApiError && error.status === 404
      ? fail(404, "Resposta ainda não registrada. Tente de novo em instantes.")
      : fail(502, "Não consegui buscar a resposta agora.");
  }
  const text = answer.trim();
  if (!text) return fail(422, "Essa resposta não tem texto para ler.");
  if (text.length > SPEECH_MAX_CHARS)
    return fail(413, "Essa resposta é longa demais para ouvir.");

  let upstream: Response;
  try {
    upstream = await fetch(new URL("/speech", env.ASSISTANT_URL), {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ text, voice: parsed.data.voz }),
      signal: request.signal,
    });
  } catch {
    return fail(502, "Não consegui falar com o assistente agora.");
  }
  if (!upstream.ok || !upstream.body) {
    if (upstream.status === 429)
      return fail(429, "Muitas leituras em sequência. Espere um minuto.");
    return fail(503, "A voz da Lina não está disponível agora.");
  }
  return new Response(upstream.body, {
    headers: {
      "Content-Type": "audio/wav",
      // A interação não muda: o mesmo navegador ouve de novo sem gastar cota (a voz está na URL, então entra na chave)
      "Cache-Control": "private, max-age=86400, immutable",
    },
  });
}
