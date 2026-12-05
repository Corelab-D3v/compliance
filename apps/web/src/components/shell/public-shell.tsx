"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import {
  NavIndicator,
  usePendingHref,
} from "@/components/motion/nav-indicator";
import { PageTransition } from "@/components/motion/page-transition";
import { NAV_TAB } from "@/components/motion/transition-types";
import { PreferenceToggles } from "@/components/preferences/preference-toggles";
import { TeamHeader } from "@/components/shell/app-shell";
import { Wordmark } from "@/components/ui/brand";
import { Icon, type IconName } from "@/components/ui/icon";
import { StableLabel } from "@/components/ui/stable-label";
import { LinaChatProvider } from "@/features/assistant/hooks/use-lina-chat";
import { AccountSlot } from "@/features/auth/components/account-menu";
import {
  SessionRefresh,
  useIsAdmin,
} from "@/features/auth/hooks/use-session-user";
import { cn } from "@/lib/cn";

const LINKS: {
  href: string;
  label: string;
  en: string;
  icon: IconName;
  match: string[];
}[] = [
  {
    href: "/chat",
    label: "Perguntar",
    en: "Ask",
    icon: "chat",
    match: ["/chat"],
  },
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

function Links({ pathname }: { pathname: string }) {
  const [going, goTo] = usePendingHref(pathname);
  const current = LINKS.find((l) =>
    l.match.some((m) => pathname.startsWith(m)),
  );
  const target = going ?? current?.href ?? null;
  return (
    <>
      <NavIndicator target={target} className="rounded-[8px] bg-teal-soft" />
      {LINKS.map((l) => {
        const on = l.href === current?.href;
        const lit = l.href === target;
        return (
          <Link
            key={l.href}
            href={l.href}
            prefetch
            transitionTypes={NAV_TAB}
            onNavigate={() => goTo(l.href)}
            data-nav-item={l.href}
            aria-current={on ? "page" : undefined}
            className={cn(
              // Peso fixo: negrito só no ativo mudava a largura a cada troca de página
              "press relative isolate inline-flex h-9 items-center gap-2 rounded-[8px] px-3 text-[14px] max-md:px-2.5",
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
            <Icon name={l.icon} size={16} className="md:hidden" />
            <StableLabel en={l.en} className="max-md:sr-only">
              {l.label}
            </StableLabel>
          </Link>
        );
      })}
    </>
  );
}

function ActiveLinks() {
  return <Links pathname={usePathname()} />;
}

export function PublicShell({ children }: { children: ReactNode }) {
  const admin = useIsAdmin();
  return (
    <div className="flex min-h-dvh flex-col">
      <SessionRefresh />
      {admin ? <TeamHeader /> : <PublicHeader />}
      <main className="min-w-0 flex-1">
        <LinaChatProvider>
          <PageTransition>{children}</PageTransition>
        </LinaChatProvider>
      </main>
    </div>
  );
}

function PublicHeader() {
  return (
    <header className="public-header sticky top-0 z-30 border-border border-b bg-bg/90 text-ink backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-[1180px] items-center justify-between gap-3 px-3 max-sm:gap-1 sm:px-8 lg:h-[60px]">
        <Link
          href="/"
          transitionTypes={NAV_TAB}
          aria-label="Lina, início"
          className="rounded-[6px] outline-offset-4"
        >
          <Wordmark />
        </Link>
        <nav
          aria-label="Principal"
          className="group/nav relative flex items-center gap-1 max-sm:gap-0"
        >
          <Suspense fallback={<Links pathname="" />}>
            <ActiveLinks />
          </Suspense>
          <Link
            href="/equipe"
            transitionTypes={NAV_TAB}
            className="ml-1 inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-[8px] border border-border-strong bg-surface px-3 text-[14px] max-sm:ml-0 max-sm:px-2.5 text-ink transition-colors hover:bg-surface-2"
          >
            <Icon name="users" size={16} />
            <StableLabel en="Team" className="max-sm:sr-only lg:hidden">
              Equipe
            </StableLabel>
            <StableLabel en="Team area" className="max-lg:hidden">
              Área da equipe
            </StableLabel>
          </Link>
          <PreferenceToggles />
          <span className="mx-1 h-6 w-px bg-border max-sm:hidden" />
          <AccountSlot />
        </nav>
      </div>
    </header>
  );
}
