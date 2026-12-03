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

export async function pushSession(token: string | null) {
  await fetch("/api/session", {
    method: token ? "POST" : "DELETE",
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
}
