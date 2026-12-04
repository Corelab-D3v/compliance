import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnswerAction, TeamReplies, TeamReply, Turn } from "../types";
import {
  forwardedCount,
  hasOpenHandoff,
  mergeTeamReplies,
  pollTeamReplies,
} from "./team-reply";

const A = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const B = "1c7f4b63-7b4f-4f2f-8e1f-3f4b2d8c0f22";

const turn = (id: string, action: AnswerAction): Turn => ({
  id: `t-${id}`,
  question: "Qual a idade mínima para investir?",
  referenceDate: "2026-12-04",
  status: "done",
  answer: {
    action,
    answer: "Não achei regra sobre isso.",
    sources: [],
    conversationId: "9d1e2f3a-1c7b-4e11-8b6f-3a526a3f4f1e",
    interactionId: id,
  },
});
const reply = (over: Partial<TeamReply> = {}): TeamReply => ({
  type: "equipe",
  interactionId: A,
  status: "aguardando_equipe",
  text: null,
  resolvedAt: null,
  updatedAt: "2026-12-04T12:00:00.000Z",
  ...over,
});
const answered = reply({
  status: "respondida",
  text: "Não há idade mínima no regulamento.",
  resolvedAt: "2026-12-04T12:05:00.000Z",
  updatedAt: "2026-12-04T12:05:00.000Z",
});

describe("mergeTeamReplies", () => {
  it("põe a resposta na troca do mesmo interactionId e avisa que chegou", () => {
    const turns = [turn(B, "responder"), turn(A, "abster_e_encaminhar")];
    const r = mergeTeamReplies(turns, [answered]);
    expect(r.turns[0]).toBe(turns[0]);
    expect(r.turns[1].teamReply).toEqual(answered);
    expect(r.answered).toEqual([answered]);
  });

  it("não troca por uma versão mais velha (cache) nem anuncia de novo", () => {
    const turns = [{ ...turn(A, "abster_e_encaminhar"), teamReply: answered }];
    expect(mergeTeamReplies(turns, [reply()]).turns).toBe(turns);
    const again = mergeTeamReplies(turns, [answered]);
    expect(again.turns).toBe(turns);
    expect(again.answered).toEqual([]);
  });

  it("ignora resposta de troca que não está na tela", () => {
    const turns = [turn(B, "responder")];
    expect(mergeTeamReplies(turns, [answered]).turns).toBe(turns);
  });
});

describe("hasOpenHandoff / forwardedCount", () => {
  it("encaminhada sem resposta conta como aberta, mesmo antes do item existir", () => {
    const turns = [turn(B, "responder"), turn(A, "abster_e_encaminhar")];
    expect(hasOpenHandoff(turns)).toBe(true);
    expect(forwardedCount(turns)).toBe(1);
    expect(hasOpenHandoff(mergeTeamReplies(turns, [answered]).turns)).toBe(
      false,
    );
  });

  it("troca sem interactionId (assistente antigo) fica de fora", () => {
    const t = turn(A, "abster_e_encaminhar");
    const old: Turn = {
      ...t,
      answer: t.answer && { ...t.answer, interactionId: null },
    };
    expect(hasOpenHandoff([old])).toBe(false);
  });
});

describe("pollTeamReplies", () => {
  let hidden = false;
  let notify = () => {};
  const visibility = {
    hidden: () => hidden,
    subscribe: (fn: () => void) => {
      notify = fn;
      return () => {
        notify = () => {};
      };
    },
  };
  const res = (waiting: number): TeamReplies => ({
    checkedAt: "2026-12-04T12:05:00.000Z",
    waiting,
    data: waiting ? [] : [answered],
  });

  beforeEach(() => {
    vi.useFakeTimers();
    hidden = false;
  });
  afterEach(() => vi.useRealTimers());

  it("consulta a cada 15 s e para no teto de 2 min", async () => {
    const check = vi.fn(async () => res(1));
    const onData = vi.fn();
    pollTeamReplies({ check, onData, visibility });
    await vi.advanceTimersByTimeAsync(14_999);
    expect(check).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10 * 60_000);
    expect(check).toHaveBeenCalledTimes(8);
    expect(onData).toHaveBeenCalledTimes(8);
  });

  it("entrega a resposta da equipe e para ao desmontar", async () => {
    const check = vi.fn(async () => res(0));
    const onData = vi.fn();
    const stop = pollTeamReplies({ check, onData, visibility });
    await vi.advanceTimersByTimeAsync(15_000);
    expect(onData).toHaveBeenCalledWith(res(0));
    stop();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(check).toHaveBeenCalledTimes(1);
  });

  it("para com a aba oculta e, ao voltar, consulta na hora com prazo novo", async () => {
    const check = vi.fn(async () => res(1));
    pollTeamReplies({ check, onData: () => {}, visibility });
    hidden = true;
    notify();
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(check).not.toHaveBeenCalled();
    hidden = false;
    notify();
    await vi.advanceTimersByTimeAsync(0);
    expect(check).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(check).toHaveBeenCalledTimes(9);
  });

  it("descarta a resposta que chega depois de parar", async () => {
    let release = (_: TeamReplies) => {};
    const check = vi.fn(() => new Promise<TeamReplies>((r) => (release = r)));
    const onData = vi.fn();
    const stop = pollTeamReplies({ check, onData, visibility });
    await vi.advanceTimersByTimeAsync(15_000);
    stop();
    release(res(0));
    await vi.advanceTimersByTimeAsync(0);
    expect(onData).not.toHaveBeenCalled();
  });
});
