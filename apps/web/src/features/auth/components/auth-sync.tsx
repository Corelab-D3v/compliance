"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { loadAuth, pushSession } from "../lib/firebase";

export function AuthSync() {
  const router = useRouter();
  useEffect(() => {
    let off: (() => void) | undefined;
    let last: string | null | undefined;
    loadAuth().then(async (auth) => {
      if (!auth) return;
      const { onIdTokenChanged } = await import("firebase/auth");
      off = onIdTokenChanged(auth, async (user) => {
        const uid = user?.uid ?? null;
        await pushSession(user ? await user.getIdToken() : null);
        if (last !== undefined && last !== uid) router.refresh();
        last = uid;
      });
    });
    return () => off?.();
  }, [router]);
  return null;
}
