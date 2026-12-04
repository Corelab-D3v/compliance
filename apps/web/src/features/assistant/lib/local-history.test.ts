import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  forgetAllConversations,
  forgetConversation,
  LOCAL_LIMIT,
  localConversations,
  rememberConversation,
} from "./local-history";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("histórico local do visitante", () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("guarda o mais novo primeiro, sem repetir, até o teto", () => {
    for (let n = 1; n <= LOCAL_LIMIT + 5; n++) rememberConversation(id(n));
    rememberConversation(id(LOCAL_LIMIT));
    const ids = localConversations();
    expect(ids).toHaveLength(LOCAL_LIMIT);
    expect(ids[0]).toBe(id(LOCAL_LIMIT));
    expect(new Set(ids).size).toBe(LOCAL_LIMIT);
    expect(ids).not.toContain(id(1));
  });

  it("encerrar tira o id; logout limpa tudo", () => {
    rememberConversation(id(1));
    rememberConversation(id(2));
    forgetConversation(id(2));
    expect(localConversations()).toEqual([id(1)]);
    forgetAllConversations();
    expect(localConversations()).toEqual([]);
  });

  it("ignora lixo guardado e sobrevive a localStorage que lança", () => {
    store.set("lina:conversas", JSON.stringify([id(1), "nao-e-id", 3]));
    expect(localConversations()).toEqual([id(1)]);
    store.set("lina:conversas", "{quebrado");
    expect(localConversations()).toEqual([]);
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("bloqueado");
      },
      setItem: () => {
        throw new Error("bloqueado");
      },
      removeItem: () => {
        throw new Error("bloqueado");
      },
    });
    expect(localConversations()).toEqual([]);
    expect(() => rememberConversation(id(1))).not.toThrow();
    expect(() => forgetAllConversations()).not.toThrow();
  });
});
