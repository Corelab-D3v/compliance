"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import type { SessionUser } from "@/lib/session";
import { loadAuth, pushSession } from "../lib/firebase";

export function AccountMenu({ team = true }: { team?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const [user, setUser] = useState<SessionUser | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // biome-ignore lint/correctness/useExhaustiveDependencies: relê a sessão a cada troca de página (login/logout)
  useEffect(() => {
    fetch("/api/session")
      .then((r) => (r.ok ? r.json() : null))
      .then(setUser)
      .catch(() => setUser(null));
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      box.current?.querySelector("button")?.focus();
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  async function signOut() {
    const auth = await loadAuth();
    if (auth) await (await import("firebase/auth")).signOut(auth);
    await pushSession(null);
    setUser(null);
    setOpen(false);
    router.refresh();
  }

  if (user === undefined) return <span className="size-9" aria-hidden />;

  if (!user)
    return (
      <Link
        href={
          team
            ? `/equipe/entrar?volta=${encodeURIComponent(pathname)}`
            : "/entrar?volta=/minha-conta"
        }
        className="inline-flex h-9 items-center gap-2 whitespace-nowrap rounded-[8px] px-3 text-[14px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink max-sm:px-2"
      >
        {team ? <Icon name="users" size={16} className="sm:hidden" /> : null}
        <span className={team ? "max-sm:sr-only" : undefined}>Entrar</span>
      </Link>
    );

  const name = user.name ?? user.email ?? "Conta";
  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={`Conta: ${name}`}
        className="grid size-9 place-items-center rounded-full bg-teal-soft font-semibold text-[13px] text-teal uppercase transition-colors hover:bg-teal hover:text-on-accent"
      >
        {name.slice(0, 1)}
      </button>
      <div
        data-popover
        inert={!open}
        className={cn(
          "absolute top-11 right-0 w-64 rounded-[12px] border border-border bg-surface p-1.5 text-ink shadow-[0_12px_32px_rgb(0_0_0/0.08)] origin-top-right transition-[opacity,translate,scale] duration-200 ease-[var(--ease-out)]",
          open
            ? "translate-y-0 scale-100 opacity-100"
            : "pointer-events-none -translate-y-1 scale-[0.96] opacity-0 duration-150",
        )}
      >
        <div className="px-3 py-2.5">
          <p className="truncate font-medium text-[14px] text-ink">{name}</p>
          {user.name && user.email ? (
            <p className="truncate text-[12.5px] text-ink-faint">
              {user.email}
            </p>
          ) : null}
          <p
            hidden={!team}
            className={cn(
              "mt-2 inline-flex rounded-full px-2 py-0.5 text-[11.5px]",
              user.admin
                ? "bg-teal-soft text-teal"
                : "bg-surface-3 text-ink-soft",
            )}
          >
            {user.admin ? "Administrador" : "Só leitura"}
          </p>
        </div>
        <div className="my-1 h-px bg-border" />
        <Link
          href="/minha-conta"
          onClick={() => setOpen(false)}
          className="flex h-9 w-full items-center rounded-[8px] px-3 text-[14px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
        >
          Minhas conversas e dados
        </Link>
        <button
          type="button"
          onClick={signOut}
          className="flex h-9 w-full items-center rounded-[8px] px-3 text-left text-[14px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
        >
          Sair
        </button>
      </div>
    </div>
  );
}
