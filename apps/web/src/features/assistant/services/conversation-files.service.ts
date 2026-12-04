import "server-only";
import { z } from "zod";
import { visitorIp } from "@/lib/client-ip";
import { env } from "@/lib/env";
import { endConversationSchema } from "../types";

const MB = 1024 * 1024;
// Mesmos tipos e tetos da API (fileChecker): imagem até 5 MB, PDF até 10 MB
const LIMITS: Record<string, { type: string; max: number }> = {
  png: { type: "image/png", max: 5 * MB },
  jpg: { type: "image/jpeg", max: 5 * MB },
  jpeg: { type: "image/jpeg", max: 5 * MB },
  webp: { type: "image/webp", max: 5 * MB },
  pdf: { type: "application/pdf", max: 10 * MB },
};
// Folga para o resto do multipart (boundary, campos)
const MAX_BODY = 10 * MB + 64 * 1024;

// `code`: o código da API (o 409 tem dois sentidos: CONVERSATION_ENDED e ATTACHMENT_LIMIT)
const fail = (status: number, message: string, code?: string) =>
  Response.json({ message, code }, { status });

/** Mesmas guardas nas duas rotas: só o próprio site, e só com a chave para assinar o repasse. */
function guard(request: Request) {
  // Outro site postando no navegador do visitante
  if (request.headers.get("sec-fetch-site") === "cross-site")
    return fail(403, "Origem não permitida.");
  if (!env.INTERNAL_API_KEY)
    return fail(503, "O envio de arquivos não está disponível agora.");
  return null;
}

function signed(request: Request) {
  const headers: Record<string, string> = {
    "x-internal-key": env.INTERNAL_API_KEY ?? "",
  };
  const ip = visitorIp(request.headers);
  if (ip) headers["x-client-ip"] = ip;
  return headers;
}

/** Erro da API em português: 409/422 já vêm prontos (com o código); limite e corpo grande, não. */
async function upstreamError(
  res: Response,
): Promise<{ message: string; code?: string }> {
  if (res.status === 429)
    return {
      message:
        "Muitos arquivos em sequência. Espere um minuto e tente de novo.",
    };
  if (res.status === 413) return { message: "Arquivo grande demais." };
  if (res.status === 409 || res.status === 422) {
    const body = z
      .object({ message: z.string().optional(), error: z.string().optional() })
      .safeParse(await res.json().catch(() => null));
    return {
      message: body.data?.message ?? "Arquivo recusado.",
      code: body.data?.error,
    };
  }
  return { message: "Não consegui enviar o arquivo agora." };
}

/**
 * POST /api/lina/attachment (multipart: conversationId + file) → API /conversation/:id/attachment.
 * Valida id, tipo e tamanho aqui antes de repassar: nada fora da lista chega à API.
 * A API pede a leitura ao assistente (dado do cliente, nunca decisão); a equipe vê no encaminhamento.
 */
export async function uploadConversationFile(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;
  // Antes de ler o corpo: não carrega na memória um envio maior que o teto
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY)
    return fail(413, "Arquivo grande demais (imagem até 5 MB, PDF até 10 MB).");
  const form = await request.formData().catch(() => null);
  const id = z.uuid().safeParse(form?.get("conversationId"));
  const file = form?.get("file");
  if (!id.success || !(file instanceof File) || !file.size)
    return fail(400, "Escolha uma imagem ou um PDF.");
  const limit = LIMITS[file.name.split(".").pop()?.toLowerCase() ?? ""];
  if (!limit || limit.type !== file.type)
    return fail(415, "Envie só imagem (PNG, JPG, WebP) ou PDF.");
  if (file.size > limit.max)
    return fail(
      413,
      `Arquivo grande demais (máximo ${limit.max / MB} MB para esse tipo).`,
    );

  const body = new FormData();
  body.set("file", file, file.name);
  let res: Response;
  try {
    res = await fetch(
      new URL(`/conversation/${id.data}/attachment`, env.API_URL),
      { method: "POST", body, headers: signed(request) },
    );
  } catch {
    return fail(502, "Não consegui enviar o arquivo agora.");
  }
  if (!res.ok) {
    const { message, code } = await upstreamError(res);
    return fail(res.status, message, code);
  }
  return Response.json({ ok: true }, { status: 201 });
}

/** POST /api/lina/end { conversationId } → API /conversation/:id/end: exclui os arquivos do visitante. */
export async function endConversation(request: Request) {
  const blocked = guard(request);
  if (blocked) return blocked;
  const body: unknown = await request.json().catch(() => null);
  const id = z.object({ conversationId: z.uuid() }).safeParse(body);
  if (!id.success) return fail(400, "Conversa inválida.");
  try {
    // Sem corpo nem Content-Type: o Fastify recusa JSON vazio
    const res = await fetch(
      new URL(`/conversation/${id.data.conversationId}/end`, env.API_URL),
      { method: "POST", headers: signed(request) },
    );
    if (!res.ok) throw new Error(String(res.status));
    return Response.json(endConversationSchema.parse(await res.json()));
  } catch {
    return fail(502, "Não consegui excluir os arquivos agora.");
  }
}
