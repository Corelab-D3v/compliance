"use client";

import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState, useSyncExternalStore } from "react";
import type { SessionUser } from "@/lib/session";

const KEY = "lina:admin";

let current: SessionUser | null | undefined;
let unlocked = false;
let inflight: Promise<void> | null = null;
const subs = new Set<() => void>();

const wasAdmin = () => {
  try {
    return localStorage.getItem(KEY) === "1";
  } catch {
    return false;
  }
};

export function refreshSession() {
  inflight ??= fetch("/api/session")
    .then((r) => (r.ok ? (r.json() as Promise<SessionUser | null>) : null))
    .catch(() => null)
    .then((user) => {
      const admin = user?.admin === true;
      if (admin && !wasAdmin()) unlocked = true;
      try {
        localStorage.setItem(KEY, admin ? "1" : "0");
      } catch {}
      // Usado pelo CSS antes da hidratação (reserva a altura do topo da equipe)
      document.documentElement.toggleAttribute("data-admin", admin);
      current = user;
      inflight = null;
      for (const fn of subs) fn();
    });
  return inflight;
}

export function takeUnlock() {
  const v = unlocked;
  unlocked = false;
  return v;
}

function subscribe(fn: () => void) {
  subs.add(fn);
  return () => {
    subs.delete(fn);
  };
}

export function useIsAdmin() {
  return useSyncExternalStore(
    subscribe,
    () => (current === undefined ? wasAdmin() : current?.admin === true),
    () => false,
  );
}

function SessionSync() {
  const pathname = usePathname();
  // biome-ignore lint/correctness/useExhaustiveDependencies: relê a sessão a cada página (login e logout)
  useEffect(() => {
    refreshSession();
  }, [pathname]);
  return null;
}

export function SessionRefresh() {
  return (
    <Suspense fallback={null}>
      <SessionSync />
    </Suspense>
  );
}

export function useUnlockPulse() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const check = () => {
      if (takeUnlock()) setOn(true);
    };
    check();
    return subscribe(check);
  }, []);
  useEffect(() => {
    if (!on) return;
    const t = window.setTimeout(() => setOn(false), 1800);
    return () => window.clearTimeout(t);
  }, [on]);
  return on;
}
