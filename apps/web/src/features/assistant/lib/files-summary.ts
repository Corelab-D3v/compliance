type Status = "sending" | "sent" | "refused";

const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** Resumo de uma linha dos arquivos da conversa: "5 arquivos enviados · 1 recusado". */
export function filesSummary(files: { status: Status }[]) {
  const n = (s: Status) => files.filter((f) => f.status === s).length;
  const sending = n("sending");
  const sent = n("sent");
  const refused = n("refused");
  const head = sending
    ? `Enviando ${plural(sending, "arquivo", "arquivos")}`
    : sent
      ? plural(sent, "arquivo enviado", "arquivos enviados")
      : "";
  const tail = refused
    ? plural(refused, "não foi enviado", "não foram enviados")
    : "";
  return { head, tail };
}

/**
 * Motivo curto de um envio que falhou, pelo status da rota /api/lina/attachment e o código da API.
 * `retry`: só quando tentar de novo pode dar certo (limite por minuto, rede).
 */
export function uploadFailure(
  status: number | null,
  code?: string,
  message?: string,
): { reason: string; retry: boolean } {
  if (status === 429)
    return { reason: "limite de envios: aguarde 1 minuto", retry: true };
  if (status === 413) return { reason: "arquivo grande demais", retry: false };
  if (status === 415)
    return { reason: "só imagem (PNG, JPG, WebP) ou PDF", retry: false };
  if (status === 409)
    return code === "ATTACHMENT_LIMIT"
      ? { reason: "limite de 5 arquivos por conversa", retry: false }
      : { reason: "a conversa já foi encerrada", retry: false };
  if (status === 422)
    return {
      reason: message ? `arquivo recusado: ${message}` : "arquivo recusado",
      retry: false,
    };
  if (status === 400)
    return { reason: "escolha uma imagem ou um PDF", retry: false };
  return { reason: "não consegui enviar agora", retry: true };
}
