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
  const tail = refused ? plural(refused, "recusado", "recusados") : "";
  return { head, tail };
}
