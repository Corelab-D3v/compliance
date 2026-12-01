"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { LinaFace } from "@/components/ui/lina";
import { NAV } from "./nav";

function trail(pathname: string) {
  for (const g of NAV) {
    const item = g.items.find((i) =>
      i.href === "/" ? pathname === "/" : pathname.startsWith(i.href),
    );
    if (item) {
      const deeper = item.href !== "/" && pathname !== item.href;
      return { group: g.label, item, deeper };
    }
  }
  return null;
}

function Crumbs({ pathname }: { pathname: string }) {
  const t = trail(pathname);
  if (!t) return null;
  return (
    <nav aria-label="Você está em" className="min-w-0">
      <ol className="flex items-center gap-1.5 truncate text-[13px]">
        <li className="text-ink-faint">{t.group}</li>
        <li aria-hidden="true" className="text-ink-faint">
          /
        </li>
        <li>
          {t.deeper ? (
            <Link
              href={t.item.href}
              className="text-ink-soft transition-colors hover:text-ink"
            >
              {t.item.label}
            </Link>
          ) : (
            <span className="font-medium text-ink" aria-current="page">
              {t.item.label}
            </span>
          )}
        </li>
        {t.deeper ? (
          <>
            <li aria-hidden="true" className="text-ink-faint">
              /
            </li>
            <li className="font-medium text-ink" aria-current="page">
              Detalhe
            </li>
          </>
        ) : null}
      </ol>
    </nav>
  );
}

function AskField() {
  const ref = useRef<HTMLInputElement>(null);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (ref.current) ref.current.focus();
        else router.push("/chat");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [router]);

  return (
    <form
      action="/chat"
      className="group/ask flex h-10 w-full max-w-[460px] items-center gap-2.5 rounded-full border border-border bg-surface pr-2 pl-1.5 transition-[border-color,box-shadow] duration-150 focus-within:border-teal focus-within:shadow-[0_0_0_3px_var(--teal-soft)]"
    >
      <LinaFace size={28} className="ring-0" />
      <label htmlFor="pergunta-topo" className="sr-only">
        Pergunte à Lina
      </label>
      <input
        ref={ref}
        id="pergunta-topo"
        name="q"
        required
        autoComplete="off"
        placeholder="Pergunte à Lina sobre uma regra…"
        className="h-full min-w-0 flex-1 bg-transparent text-[13.5px] text-ink outline-none placeholder:text-ink-faint"
      />
      <kbd className="hidden rounded-[6px] border border-border bg-surface-2 px-1.5 py-0.5 font-sans text-[11px] text-ink-faint group-focus-within/ask:hidden xl:inline">
        Ctrl K
      </kbd>
      <button
        type="submit"
        aria-label="Perguntar"
        className="hidden size-7 place-items-center rounded-full bg-teal-strong text-on-accent group-focus-within/ask:grid"
      >
        <Icon name="send" size={14} strokeWidth={2} />
      </button>
    </form>
  );
}

function Bar({ pathname, pending }: { pathname: string; pending: number }) {
  const ask = pathname !== "/" && !pathname.startsWith("/chat");
  return (
    <div className="sticky top-0 z-20 hidden h-[60px] items-center gap-6 border-border/80 border-b bg-bg/85 px-7 backdrop-blur-md lg:flex">
      <div className="min-w-0 flex-1">
        <Crumbs pathname={pathname} />
      </div>
      {ask ? <AskField /> : null}
      <div className="flex flex-1 items-center justify-end gap-2">
        <Link
          href="/equipe/fila"
          aria-label={`Encaminhamentos pendentes: ${pending}`}
          title={`${pending} perguntas esperando a equipe`}
          className="relative grid size-9 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Icon name="bell" size={19} />
          {pending > 0 ? (
            <span className="absolute top-1.5 right-2 size-2 rounded-full bg-orange ring-2 ring-bg" />
          ) : null}
        </Link>
        <Link
          href="/avaliacoes"
          aria-label="Como a Lina é avaliada"
          title="Como a Lina é avaliada"
          className="grid size-9 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
        >
          <Icon name="info" size={19} />
        </Link>
      </div>
    </div>
  );
}

function ActiveBar({ pending }: { pending: number }) {
  return <Bar pathname={usePathname()} pending={pending} />;
}

export function TopBar({ pending }: { pending: number }) {
  return (
    <Suspense fallback={<Bar pathname="" pending={pending} />}>
      <ActiveBar pending={pending} />
    </Suspense>
  );
}
