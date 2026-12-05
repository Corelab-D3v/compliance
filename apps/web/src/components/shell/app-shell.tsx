"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useEffect, useState } from "react";
import {
  NavIndicator,
  usePendingHref,
} from "@/components/motion/nav-indicator";
import { PageTransition } from "@/components/motion/page-transition";
import { NAV_TAB } from "@/components/motion/transition-types";
import { PreferenceToggles } from "@/components/preferences/preference-toggles";
import { Wordmark } from "@/components/ui/brand";
import { Icon, type IconName } from "@/components/ui/icon";
import { LinaChatProvider } from "@/features/assistant/hooks/use-lina-chat";
import { AccountMenu } from "@/features/auth/components/account-menu";
import {
  SessionRefresh,
  useUnlockPulse,
} from "@/features/auth/hooks/use-session-user";
import {
  getNavCounts,
  type NavCounts,
} from "@/features/dashboard/services/nav-counts.action";
import { ConsoleSearch } from "@/features/search/components/console-search";
import { cn } from "@/lib/cn";
import { isActive, NAV_ITEMS } from "./nav";

function Links({
  pathname,
  counts,
  unlock = false,
}: {
  pathname: string;
  counts: NavCounts;
  unlock?: boolean;
}) {
  const [going, goTo] = usePendingHref(pathname);
  const current = NAV_ITEMS.find((item) => isActive(pathname, item.href));
  const target = going ?? current?.href ?? null;
  return (
    <>
      <NavIndicator target={target} className="rounded-[8px] bg-teal-soft" />
      {NAV_ITEMS.map((item, i) => {
        const on = item.href === current?.href;
        const lit = item.href === target;
        const n = item.count ? counts[item.count] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            prefetch
            transitionTypes={NAV_TAB}
            onNavigate={() => goTo(item.href)}
            data-nav-item={item.href}
            aria-current={on ? "page" : undefined}
            style={unlock ? { animationDelay: `${220 + i * 55}ms` } : undefined}
            className={cn(
              unlock &&
                "motion-safe:animate-[unlock-in_460ms_var(--ease-out)_both]",
              "press relative isolate inline-flex h-9 shrink-0 items-center gap-2 rounded-[8px] px-3 text-[14px] max-sm:gap-1 max-sm:px-2",
              // No celular o logo já leva ao Hoje: o espaço vai para a lupa da pesquisa
              item.href === "/equipe" && "max-sm:hidden",
              lit
                ? "font-medium text-teal"
                : "text-ink-soft hover:bg-surface-3 hover:text-ink",
            )}
          >
            {on ? (
              // Pílula do HTML do servidor, até a NavIndicator assumir
              <span
                aria-hidden="true"
                className="absolute inset-0 -z-10 rounded-[8px] bg-teal-soft group-data-pill-ready/nav:hidden"
              />
            ) : null}
            <Icon name={item.icon} size={16} className="sm:hidden" />
            <span className="max-sm:sr-only">{item.label}</span>
            {n > 0 ? (
              <span
                className={cn(
                  "grid h-5 min-w-5 place-items-center rounded-full px-1.5 font-medium text-[11px] tabular-nums",
                  item.count === "pending"
                    ? "bg-teal text-on-accent"
                    : "bg-surface-3 text-ink-soft",
                )}
              >
                {n > 99 ? "99+" : n}
              </span>
            ) : null}
          </Link>
        );
      })}
    </>
  );
}

const SITE: { href: string; label: string; icon: IconName; match: string[] }[] =
  [
    { href: "/chat", label: "Perguntar", icon: "chat", match: ["/chat"] },
    {
      href: "/documentos",
      label: "Documentos",
      icon: "docs",
      match: ["/documentos"],
    },
    {
      href: "/avaliacoes",
      label: "Transparência",
      icon: "trend",
      match: ["/avaliacoes", "/conformidade", "/busca"],
    },
  ];

function SiteLinks() {
  return (
    <Suspense fallback={<SiteLinksAt pathname="" />}>
      <ActiveSiteLinks />
    </Suspense>
  );
}

function ActiveSiteLinks() {
  return <SiteLinksAt pathname={usePathname()} />;
}

function SiteLinksAt({ pathname }: { pathname: string }) {
  return (
    <fieldset
      aria-label="Site"
      className="ml-1 flex min-w-0 shrink-0 items-center gap-0.5 rounded-[10px] border border-border bg-surface-2 p-0.5 max-sm:ml-0.5"
    >
      {SITE.map((l) => {
        const on = l.match.some((m) => pathname.startsWith(m));
        return (
          <Link
            key={l.href}
            href={l.href}
            prefetch
            transitionTypes={NAV_TAB}
            title={l.label}
            aria-current={on ? "page" : undefined}
            className={cn(
              "group/site press inline-flex h-8 items-center rounded-[8px] px-2 text-[13.5px] transition-colors hover:bg-surface focus-visible:bg-surface",
              on
                ? "bg-surface font-medium text-teal shadow-[0_1px_2px_rgb(0_0_0/0.06)]"
                : "text-ink-soft hover:text-ink",
            )}
          >
            <Icon name={l.icon} size={16} />
            <span
              className={cn(
                "grid grid-cols-[0fr] transition-[grid-template-columns] duration-200 ease-out group-hover/site:grid-cols-[1fr] group-focus-visible/site:grid-cols-[1fr] min-[1600px]:grid-cols-[1fr] max-sm:hidden",
                on && "grid-cols-[1fr]",
              )}
            >
              <span className="overflow-hidden whitespace-nowrap">
                <span className="pl-1.5">{l.label}</span>
              </span>
            </span>
            <span className="sr-only sm:hidden">{l.label}</span>
          </Link>
        );
      })}
    </fieldset>
  );
}

function ActiveLinks({
  counts,
  unlock,
}: {
  counts: NavCounts;
  unlock: boolean;
}) {
  return <Links pathname={usePathname()} counts={counts} unlock={unlock} />;
}

export function TeamHeader() {
  const [counts, setCounts] = useState<NavCounts>({ pending: 0, incidents: 0 });
  useEffect(() => {
    getNavCounts()
      .then(setCounts)
      .catch(() => {});
  }, []);

  const unlock = useUnlockPulse();
  return (
    <header className="sticky top-0 z-30 border-border border-b bg-bg/90 text-ink backdrop-blur-md">
      <SessionRefresh />
      <div className="flex h-14 w-full items-center justify-between gap-2 px-3 sm:gap-3 sm:px-8 lg:h-[60px]">
        <Link
          href="/equipe"
          transitionTypes={NAV_TAB}
          aria-label="Lina, área da equipe"
          className="flex items-center gap-2.5 rounded-[6px] outline-offset-4"
        >
          <Wordmark className="max-sm:[&>span:last-child]:hidden" />
          <span
            className={cn(
              "relative inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px] text-ink-soft max-sm:hidden",
              unlock &&
                "motion-safe:animate-[unlock-glow_1100ms_var(--ease-out)_both]",
            )}
          >
            {unlock ? (
              <Icon
                name="lock"
                size={12}
                className="-ml-0.5 text-teal motion-safe:animate-[lock-open_700ms_var(--ease-out)_both]"
              />
            ) : null}
            Equipe
          </span>
        </Link>
        <search className="ml-auto flex shrink-0 xl:mx-auto xl:shrink">
          <ConsoleSearch />
        </search>
        <nav
          aria-label="Equipe"
          className="group/nav relative flex min-w-0 items-center gap-1 max-sm:gap-0.5 max-sm:overflow-x-auto max-sm:[scrollbar-width:none]"
        >
          <Suspense fallback={<Links pathname="" counts={counts} />}>
            <ActiveLinks counts={counts} unlock={unlock} />
          </Suspense>
          <SiteLinks />
          <PreferenceToggles />
          <span className="mx-1 h-6 w-px bg-border max-sm:hidden" />
          <Suspense>
            <AccountMenu />
          </Suspense>
        </nav>
      </div>
    </header>
  );
}

export function AppShell({
  children,
  notice,
}: {
  children: ReactNode;
  /** Faixa logo abaixo do topo, fora da transição de página (ex.: modo leitura). */
  notice?: ReactNode;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <TeamHeader />
      {notice}
      <main className="min-w-0 flex-1">
        <LinaChatProvider>
          <PageTransition>{children}</PageTransition>
        </LinaChatProvider>
      </main>
    </div>
  );
}
