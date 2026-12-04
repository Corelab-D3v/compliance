"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { forgetAllConversations } from "@/features/assistant/lib/local-history";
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
        // Saiu (logout, conta apagada): o histórico local não passa para o próximo visitante
        if (last && !uid) forgetAllConversations();
        if (last !== undefined && last !== uid) router.refresh();
        last = uid;
      });
    });
    return () => off?.();
  }, [router]);
  return null;
}
