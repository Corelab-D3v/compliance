import type { TeamReplies, TeamReply, Turn } from "../types";

/** Troca encaminhada: a Lina se absteve ou a API já tem um encaminhamento para ela. */
export const isForwarded = (t: Turn) =>
  Boolean(t.answer?.interactionId) &&
  (t.answer?.action === "abster_e_encaminhar" || Boolean(t.teamReply));

/** Encaminhamentos das trocas na tela, abertos ou não; só cresce quando chega um novo. */
export const forwardedCount = (turns: Turn[]) =>
  turns.filter(isForwarded).length;

/** Há troca encaminhada sem resposta da equipe? Enquanto houver, o chat consulta. */
export const hasOpenHandoff = (turns: Turn[]) =>
  turns.some((t) => isForwarded(t) && t.teamReply?.status !== "respondida");

/**
 * Junta as respostas da equipe nas trocas pelo interactionId. Vence o `updatedAt` mais novo, não a
 * última que chegou (a conversa reaberta pode vir do cache). Devolve as mesmas trocas se nada mudou
 * e quais passaram a `respondida` agora (para anunciar).
 */
export function mergeTeamReplies(turns: Turn[], replies: TeamReply[]) {
  const byId = new Map(replies.map((r) => [r.interactionId, r]));
  const answered: TeamReply[] = [];
  let changed = false;
  const next = turns.map((t) => {
    const r = t.answer?.interactionId && byId.get(t.answer.interactionId);
    if (!r) return t;
    const old = t.teamReply;
    if (old && Date.parse(old.updatedAt) > Date.parse(r.updatedAt)) return t;
    if (old?.updatedAt === r.updatedAt && old.status === r.status) return t;
    if (r.status === "respondida" && old?.status !== "respondida")
      answered.push(r);
    changed = true;
    return { ...t, teamReply: r };
  });
  return { turns: changed ? next : turns, answered };
}

export type Visibility = {
  hidden: () => boolean;
  subscribe: (fn: () => void) => () => void;
};

/**
 * Consulta a cada `every` ms até `window` ms depois de começar (ou de a aba voltar a ficar visível).
 * Para com a aba oculta e ao chamar o retorno. `setTimeout` encadeado: nunca duas consultas juntas.
 */
export function pollTeamReplies({
  check,
  onData,
  visibility,
  every = 15_000,
  window = 120_000,
}: {
  check: () => Promise<TeamReplies | null>;
  onData: (r: TeamReplies) => void;
  visibility: Visibility;
  every?: number;
  window?: number;
}) {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let deadline = Date.now() + window;

  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (!stopped && !visibility.hidden() && Date.now() + ms <= deadline)
      timer = setTimeout(tick, ms);
  };
  async function tick() {
    if (stopped || visibility.hidden()) return;
    const r = await check().catch(() => null);
    if (stopped) return;
    if (r) onData(r);
    schedule(every);
  }

  const unsubscribe = visibility.subscribe(() => {
    if (visibility.hidden()) return clearTimeout(timer);
    deadline = Date.now() + window;
    schedule(0);
  });
  schedule(every);

  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
  };
}
