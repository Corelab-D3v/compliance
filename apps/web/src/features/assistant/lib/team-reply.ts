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
 * Consulta a equipe a cada `every` ms nos primeiros `fast` ms; depois o intervalo dobra até `max`,
 * por até `window` ms. Para com a aba oculta; ao voltar (visível ou foco) consulta na hora e o ciclo
 * recomeça. Para ao chamar o retorno. `setTimeout` encadeado e uma consulta por vez: a aba que volta
 * avisa duas vezes (visibilitychange e focus), e a segunda não abre outra consulta em voo.
 */
export function pollTeamReplies({
  check,
  onData,
  visibility,
  every = 15_000,
  fast = 120_000,
  max = 60_000,
  window = 30 * 60_000,
}: {
  check: () => Promise<TeamReplies | null>;
  onData: (r: TeamReplies) => void;
  visibility: Visibility;
  every?: number;
  fast?: number;
  max?: number;
  window?: number;
}) {
  let stopped = false;
  let busy = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let start = Date.now();
  let wait = every;

  const schedule = (ms: number) => {
    clearTimeout(timer);
    if (!stopped && !visibility.hidden() && Date.now() + ms - start <= window)
      timer = setTimeout(tick, ms);
  };
  async function tick() {
    if (stopped || busy || visibility.hidden()) return;
    busy = true;
    const r = await check().catch(() => null);
    busy = false;
    if (stopped) return;
    if (r) onData(r);
    wait = Date.now() - start < fast ? every : Math.min(wait * 2, max);
    schedule(wait);
  }

  const unsubscribe = visibility.subscribe(() => {
    if (visibility.hidden()) return clearTimeout(timer);
    start = Date.now();
    wait = every;
    if (!busy) schedule(0); // em voo: a consulta atual já reagenda com o ciclo novo
  });
  schedule(every);

  return () => {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
  };
}
