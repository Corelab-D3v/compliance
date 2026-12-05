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
import { StableLabel } from "@/components/ui/stable-label";
import { LinaChatProvider } from "@/features/assistant/hooks/use-lina-chat";
import { AccountSlot } from "@/features/auth/components/account-menu";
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
  counts: NavCounts | null;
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
        const n = item.count && counts ? counts[item.count] : 0;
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
                item.href !== "/chat" &&
                "motion-safe:animate-[unlock-in_460ms_var(--ease-out)_both]",
              // Peso fixo: negrito só no ativo mudava a largura a cada troca de página
              "press relative isolate inline-flex h-9 shrink-0 items-center gap-2 rounded-[8px] px-3 text-[14px] lg:max-xl:px-2",
              lit
                ? "text-teal"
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
            <StableLabel en={item.en}>{item.label}</StableLabel>
            {item.count ? (
              // Lugar reservado desde o 1º quadro: a contagem chega depois e não empurra o menu
              <span
                className={cn(
                  "grid h-5 min-w-7 place-items-center rounded-full px-1 font-medium text-[11px] tabular-nums transition-opacity duration-200",
                  counts ? "opacity-100" : "opacity-0",
                  item.count === "pending" && n > 0
                    ? "bg-teal text-on-accent"
                    : "bg-surface-3 text-ink-soft",
                )}
              >
                {counts ? (n > 99 ? "99+" : n) : null}
              </span>
            ) : null}
          </Link>
        );
      })}
    </>
  );
}

const SITE: {
  href: string;
  label: string;
  en: string;
  icon: IconName;
  match: string[];
}[] = [
  {
    href: "/documentos",
    label: "Documentos",
    en: "Documents",
    icon: "docs",
    match: ["/documentos"],
  },
  {
    href: "/avaliacoes",
    label: "Transparência",
    en: "Transparency",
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
      className="flex shrink-0 items-center gap-0.5 rounded-[10px] border border-border bg-surface-2 p-0.5"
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
              "press inline-flex h-8 items-center rounded-[8px] px-2 text-[13.5px] transition-colors hover:bg-surface focus-visible:bg-surface",
              on
                ? "bg-surface font-medium text-teal shadow-[0_1px_2px_rgb(0_0_0/0.06)]"
                : "text-ink-soft hover:text-ink",
            )}
          >
            <Icon name={l.icon} size={16} />
            {/* Rótulo só em tela larga; abrir no hover, no foco ou no ativo
                empurrava as abas da equipe (até 88 px). O ativo fica marcado
                pelo fundo e pela cor. */}
            <span className="grid grid-cols-[0fr] min-[1600px]:grid-cols-[1fr] max-sm:hidden">
              <span className="overflow-hidden whitespace-nowrap">
                <StableLabel en={l.en} className="pl-1.5">
                  {l.label}
                </StableLabel>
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
  counts: NavCounts | null;
  unlock: boolean;
}) {
  return <Links pathname={usePathname()} counts={counts} unlock={unlock} />;
}

export function TeamHeader() {
  // null = carregando ou sem acesso: o lugar da contagem fica reservado e vazio
  const [counts, setCounts] = useState<NavCounts | null>(null);
  useEffect(() => {
    getNavCounts()
      .then(setCounts)
      .catch(() => {});
  }, []);

  const unlock = useUnlockPulse();
  return (
    <header className="sticky top-0 z-30 border-border border-b bg-bg/90 text-ink backdrop-blur-md">
      <SessionRefresh />
      {/* Abaixo de lg as abas descem para uma 2ª linha: na mesma linha não cabiam e empurravam conta e preferências para fora da tela */}
      <div className="flex w-full flex-wrap items-center gap-x-2 px-3 sm:gap-x-3 sm:px-8 lg:h-[60px] lg:flex-nowrap lg:max-xl:gap-x-2 lg:max-xl:px-5">
        <Link
          href="/"
          transitionTypes={NAV_TAB}
          aria-label="Lina, início"
          className="flex h-14 shrink-0 items-center gap-2.5 rounded-[6px] outline-offset-4 lg:h-auto"
        >
          <Wordmark className="max-sm:[&>span:last-child]:hidden" />
          <span
            className={cn(
              "relative inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px] text-ink-soft max-sm:hidden lg:max-xl:hidden",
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
            <StableLabel en="Team">Equipe</StableLabel>
          </span>
        </Link>
        {/* Só a busca encolhe em xl; as abas e o grupo da direita ficam com a largura toda */}
        <search className="ml-auto flex min-w-0 shrink-0 xl:mx-auto xl:shrink">
          <ConsoleSearch />
        </search>
        <nav
          aria-label="Equipe"
          className="group/nav relative flex min-w-0 items-center gap-1 lg:shrink-0 lg:max-xl:gap-0.5 max-lg:order-last max-lg:-mx-3 max-lg:h-12 max-lg:basis-[calc(100%+1.5rem)] max-lg:overflow-x-auto max-lg:border-border max-lg:border-t max-lg:px-3 max-lg:[scrollbar-width:none] max-sm:gap-0.5 max-sm:[mask-image:linear-gradient(90deg,transparent,black_12px,black_calc(100%-12px),transparent)] sm:max-lg:-mx-8 sm:max-lg:basis-[calc(100%+4rem)] sm:max-lg:px-8"
        >
          <Suspense fallback={<Links pathname="" counts={counts} />}>
            <ActiveLinks counts={counts} unlock={unlock} />
          </Suspense>
        </nav>
        <div className="flex shrink-0 items-center gap-1 max-sm:gap-0.5">
          <SiteLinks />
          <PreferenceToggles />
          <span className="mx-1 h-6 w-px bg-border max-sm:hidden" />
          <AccountSlot team />
        </div>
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
