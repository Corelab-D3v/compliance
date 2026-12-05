import type { IconName } from "@/components/ui/icon";
import type { PillTone } from "@/components/ui/pill";
import type { HandoffDecision, HandoffKind } from "../types";
import type { CheckRow } from "./suggested-check";

type Meta = { label: string; tone: PillTone; icon: IconName };

/** Selo do motivo do encaminhamento (ordem = ordem dos filtros). */
export const KIND: Record<HandoffKind, Meta> = {
  dossie_completo: {
    label: "Pronto para aprovação",
    tone: "green",
    icon: "checkCircle",
  },
  divergencia: { label: "Divergência", tone: "orange", icon: "alert" },
  alerta_arquivo: {
    label: "Alerta no arquivo",
    tone: "purple",
    icon: "shield",
  },
  depende_documento: {
    label: "Depende de documento",
    tone: "blue",
    icon: "docs",
  },
  sem_regra: { label: "Sem regra", tone: "gray", icon: "search" },
};

/** Decisão de cadastro gravada ao resolver: na fila e no chat do cliente. */
export const DECISION: Record<
  HandoffDecision,
  Meta & { action: string; client: string; done: string }
> = {
  aprovado: {
    label: "Cadastro aprovado",
    action: "Aprovar cadastro",
    client: "Cadastro aprovado pela equipe",
    done: "Cadastro aprovado. A resposta foi para o chat do cliente.",
    tone: "green",
    icon: "check",
  },
  complementacao: {
    label: "Complementação pedida",
    action: "Pedir complementação",
    client: "A equipe pediu complementação",
    done: "Complementação pedida. A resposta foi para o chat do cliente.",
    tone: "orange",
    icon: "clip",
  },
  recusado: {
    label: "Cadastro recusado",
    action: "Recusar",
    client: "Cadastro não aprovado pela equipe",
    done: "Cadastro recusado. A resposta foi para o chat do cliente.",
    tone: "purple",
    icon: "close",
  },
};

export const DECISIONS = Object.keys(DECISION) as HandoffDecision[];

/** Só estes motivos pedem decisão de cadastro; nos outros a equipe só responde. */
export const DECIDABLE: ReadonlySet<HandoffKind> = new Set([
  "dossie_completo",
  "divergencia",
  "depende_documento",
]);

/** O que falta, em itens que o cliente entende, a partir da conferência sugerida. */
export function missingFromCheck(rows: CheckRow[]) {
  const need: Record<string, string> = {
    ficha: "Ficha cadastral",
    comprovante: "Comprovante de endereço",
    origem: "Declaração de origem dos recursos",
    endereco: "Comprovante de endereço com o mesmo endereço da ficha cadastral",
    aporte: "Comprovação de cada parcela do aporte acima de US$ 50 mil",
  };
  return rows
    .filter((r) => r.state === "atencao" && need[r.key])
    .map((r) => need[r.key]);
}

/** Mensagem pronta (editável) que a equipe manda ao cliente com a decisão. */
export function decisionMessage(decision: HandoffDecision, missing: string[]) {
  switch (decision) {
    case "aprovado":
      return "Conferimos seus documentos e seu cadastro foi aprovado pela equipe.";
    case "complementacao":
      return `Conferimos seus documentos e, para seguir com o cadastro, precisamos que você envie pelo clipe do chat:\n${(missing.length ? missing : [""]).map((m) => `- ${m}`).join("\n")}`;
    case "recusado":
      return "Conferimos seus documentos e não foi possível aprovar seu cadastro. Fale com a equipe de compliance pelo chat para entender o motivo e os próximos passos.";
  }
}
