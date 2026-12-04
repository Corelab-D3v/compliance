/**
 * Conversas que ESTE navegador criou (visitante sem login): é tudo o que o histórico dele mostra.
 * Nunca a lista geral da API, nem filtro por IP (IP é compartilhado em NAT e wi-fi de evento).
 * localStorage pode faltar ou lançar (aba anônima, bloqueio): aí o histórico fica vazio, só isso.
 */
const KEY = "lina:conversas";
export const LOCAL_LIMIT = 30;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids guardados, mais novo primeiro. */
export function localConversations(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(v)) return [];
    return v
      .filter((x): x is string => typeof x === "string" && UUID.test(x))
      .slice(0, LOCAL_LIMIT);
  } catch {
    return [];
  }
}

function save(ids: string[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(ids));
  } catch {}
}

export function rememberConversation(id: string) {
  save(
    [id, ...localConversations().filter((x) => x !== id)].slice(0, LOCAL_LIMIT),
  );
}

export function forgetConversation(id: string) {
  save(localConversations().filter((x) => x !== id));
}

/** Logout: o próximo visitante deste aparelho não herda as conversas de quem estava logado. */
export function forgetAllConversations() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}
