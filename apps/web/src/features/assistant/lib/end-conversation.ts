import type { EndConversation, Turn } from "../types";

const count = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;

/** "a, b, c e mais 2": até 3 nomes, para o aviso não virar parágrafo. */
export function shortList(names: string[]) {
  const head = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${head} e mais ${names.length - 3}` : head;
}

/** Encaminhamento ainda aberto: sem teamReply também conta (o handoff nasce sem await na API). */
export const hasOpenHandoff = (turns: Turn[]) =>
  turns.some((t) =>
    t.teamReply
      ? t.teamReply.status === "aguardando_equipe"
      : t.answer?.action === "abster_e_encaminhar",
  );

/** O que acontece com a conversa: sem login ela sai do histórico deste navegador (finish a esquece). */
export const endConversationLine = (signedIn: boolean) =>
  signedIn
    ? "A conversa continua em Minha conta e você começa uma nova."
    : "A conversa sai do histórico deste navegador e você começa uma nova.";

/** Parágrafos do modal "Encerrar conversa?": o destino dos arquivos (se houver) e o da conversa. */
export function endConfirmText(
  files: number,
  openHandoff: boolean,
  signedIn: boolean,
) {
  const conversation = endConversationLine(signedIn);
  if (!files) return [conversation];
  if (openHandoff)
    return [
      files === 1
        ? "Seu arquivo fica só com a equipe até o atendimento terminar e depois é excluído."
        : "Seus arquivos ficam só com a equipe até o atendimento terminar e depois são excluídos.",
      conversation,
    ];
  return [
    files === 1
      ? "O arquivo que você enviou e o que a Lina leu dele serão excluídos. Não dá para desfazer."
      : `Os ${files} arquivos que você enviou e o que a Lina leu deles serão excluídos. Não dá para desfazer.`,
    conversation,
  ];
}

/** Aviso depois do encerramento, com os nomes quando a API manda; senão, a contagem. */
export function endNotice({
  deleted,
  keptForHandoff,
  pending,
  deletedFiles,
  keptFiles,
}: EndConversation) {
  if (keptFiles.length)
    return `Conversa encerrada. ${keptFiles.length === 1 ? "Fica com a equipe até o atendimento terminar e depois é excluído" : "Ficam com a equipe até o atendimento terminar e depois são excluídos"}: ${shortList(keptFiles)}.`;
  if (keptForHandoff)
    return `Conversa encerrada. ${count(keptForHandoff, "documento fica", "documentos ficam")} com a equipe até o atendimento terminar e depois ${keptForHandoff === 1 ? "é excluído" : "são excluídos"}.`;
  if (pending)
    return `Conversa encerrada. ${count(pending, "documento ainda será excluído", "documentos ainda serão excluídos")} em instantes.`;
  if (deletedFiles.length)
    return `Conversa encerrada. Excluímos: ${shortList(deletedFiles)}.`;
  if (deleted)
    return `Conversa encerrada. Excluímos ${count(deleted, "documento seu", "documentos seus")}.`;
  return "Conversa encerrada.";
}

/** Passos do modal: abrir, cancelar e confirmar; confirmar duas vezes não encerra duas vezes. */
export type EndDialog = "closed" | "open" | "confirmed";
export function endDialogStep(
  state: EndDialog,
  action: "open" | "cancel" | "confirm",
): EndDialog {
  if (action === "open") return "open";
  if (action === "cancel") return state === "open" ? "closed" : state;
  return state === "open" ? "confirmed" : state;
}
