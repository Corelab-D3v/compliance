"use client";

import type { Auth } from "firebase/auth";

let pending: Promise<Auth | null> | null = null;

export function loadAuth(): Promise<Auth | null> {
  pending ??= (async () => {
    const config = await fetch("/api/auth/config")
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (!config) return null;
    const [{ getApps, initializeApp }, { getAuth }] = await Promise.all([
      import("firebase/app"),
      import("firebase/auth"),
    ]);
    const app = getApps()[0] ?? initializeApp(config);
    return getAuth(app);
  })();
  return pending;
}

// Último envio, para o mesmo token não ir duas vezes (o SDK avisa a troca e quem renovou também envia)
let pushed: { token: string | null; done: Promise<boolean> } | undefined;

/**
 * Grava (token) ou apaga (null) o cookie httpOnly da sessão. Devolve true se o cookie anterior tinha
 * token vencido: a página veio sem login e precisa recarregar os dados.
 */
export function pushSession(token: string | null): Promise<boolean> {
  if (pushed?.token === token) return pushed.done;
  const done = fetch("/api/session", {
    method: token ? "POST" : "DELETE",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  })
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      return token ? (await r.json()).stale === true : false;
    })
    .catch(() => {
      if (pushed?.done === done) pushed = undefined; // falhou: o próximo envio tenta de novo
      return false;
    });
  pushed = { token, done };
  return done;
}

/** Renova antes de vencer: o SDK renova 5 min antes, mas aba congelada ou notebook dormindo perdem esse timer. */
const EARLY_MS = 5 * 60_000;
let renewing: Promise<boolean> | undefined;

/**
 * Deixa o cookie com um token válido. Sem `force`, só renova se o token vence em menos de 5 min
 * (sem rede no caso comum); com `force`, renova sempre (a API recusou o token). Uma renovação por
 * vez: ao voltar à aba, sessão, chat e consulta da equipe pedem juntos. false sem login.
 */
export function renewSession(force = false): Promise<boolean> {
  renewing ??= (async () => {
    const auth = await loadAuth();
    if (!auth) return false;
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) return false;
    const { expirationTime } = await user.getIdTokenResult();
    const late = Date.parse(expirationTime) - Date.now() < EARLY_MS;
    await pushSession(await user.getIdToken(force || late));
    return true;
  })()
    .catch(() => false)
    .finally(() => {
      renewing = undefined;
    });
  return renewing;
}

/** O servidor recusou por sessão vencida: route handler com 401 ou action com `login: true`. */
const sessionRejected = (r: unknown) =>
  r instanceof Response
    ? r.status === 401
    : typeof r === "object" && r !== null && "login" in r && r.login === true;

/**
 * Chamada ao servidor que depende do login: renova o token se está para vencer e, se ainda assim
 * o servidor responder sessão vencida, renova à força e repete uma vez (nunca em laço).
 */
export async function withSession<T>(
  run: () => Promise<T>,
  renew: (force?: boolean) => Promise<boolean> = renewSession,
): Promise<T> {
  await renew();
  const first = await run();
  if (!sessionRejected(first) || !(await renew(true))) return first;
  return run();
}
