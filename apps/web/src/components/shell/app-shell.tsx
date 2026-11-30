"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, Suspense, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { Folders } from "@/components/ui/illustrations";
import { LinaChatProvider } from "@/features/assistant/hooks/use-lina-chat";
import { cn } from "@/lib/cn";
import { NAV } from "./nav";

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);

function Logo() {
  return (
    <Link href="/" className="inline-flex" aria-label="Lina, início">
      <span className="serif text-[34px] text-sidebar-ink leading-none">
        Lina
      </span>
    </Link>
  );
}

function NavList({
  pathname,
  onNavigate,
}: {
  pathname: string;
  onNavigate?: () => void;
}) {
  const renderItem = (item: (typeof NAV)[number]) => {
    const active = isActive(pathname, item.href);
    return (
      <li key={item.href}>
        <Link
          href={item.href}
          onClick={onNavigate}
          aria-current={active ? "page" : undefined}
          className={cn(
            "flex h-12 items-center gap-3 rounded-[12px] px-3.5 text-[15.5px] transition-colors duration-150",
            active
              ? "bg-sidebar-2 text-orange"
              : "text-sidebar-ink hover:bg-sidebar-2/60",
          )}
        >
          <Icon name={item.icon} size={22} strokeWidth={active ? 2.1 : 1.7} />
          {item.label}
        </Link>
      </li>
    );
  };
  return (
    <nav aria-label="Menu principal">
      <ul className="space-y-1.5">
        {NAV.filter((i) => !i.team).map(renderItem)}
      </ul>
      <p className="mt-6 mb-2 px-3.5 text-[11px] text-sidebar-ink-soft uppercase tracking-[0.12em]">
        Equipe
      </p>
      <ul className="space-y-1">{NAV.filter((i) => i.team).map(renderItem)}</ul>
    </nav>
  );
}

function ActiveNav(props: { onNavigate?: () => void }) {
  return <NavList pathname={usePathname()} {...props} />;
}

// usePathname é dado de runtime: fica em Suspense para não travar a casca estática
function Nav(props: { onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavList pathname="" {...props} />}>
      <ActiveNav {...props} />
    </Suspense>
  );
}

function SidebarFooter() {
  return (
    <div className="relative mt-auto overflow-hidden pt-6">
      <svg
        viewBox="0 0 200 400"
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-[400px] w-full"
        preserveAspectRatio="none"
      >
        <path
          d="M0 70C40 20 120 0 200 40V400H0z"
          fill="var(--sidebar-2)"
          opacity="0.75"
        />
        <path
          d="M0 300C60 250 150 260 200 230V400H0z"
          fill="var(--sidebar-2)"
        />
      </svg>
      <div className="relative px-6 pt-12">
        <p className="text-[15px] text-sidebar-ink leading-snug">
          Sua dúvida respondida,
          <br />
          sempre com a fonte.
        </p>
        <Link
          href="/avaliacoes"
          className="mt-3 inline-flex h-9 items-center gap-2 rounded-full border border-sidebar-ink/70 px-4 text-[13.5px] text-sidebar-ink transition-colors hover:bg-sidebar-ink/10"
        >
          Saiba mais <Icon name="arrowRight" size={15} />
        </Link>
      </div>
      <Folders className="relative mt-6 -mb-2 ml-1 h-auto w-[190px]" />
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-dvh lg:pl-[208px]">
      <aside
        className="fixed inset-y-0 left-0 z-30 hidden w-[208px] flex-col bg-sidebar lg:flex"
        style={{ viewTransitionName: "site-sidebar" }}
      >
        <div className="px-6 pt-7 pb-8">
          <Logo />
        </div>
        <div className="px-3">
          <Nav />
        </div>
        <SidebarFooter />
      </aside>

      <header
        className="sticky top-0 z-30 flex h-14 items-center justify-between bg-sidebar px-4 lg:hidden"
        style={{ viewTransitionName: "site-topbar" }}
      >
        <Logo />
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir o menu"
          aria-expanded={open}
          className="grid size-10 place-items-center rounded-[10px] text-sidebar-ink"
        >
          <Icon name="menu" />
        </button>
      </header>

      <div
        className={cn(
          "fixed inset-0 z-50 lg:hidden",
          open ? "pointer-events-auto" : "pointer-events-none",
        )}
        aria-hidden={!open}
      >
        <button
          type="button"
          tabIndex={-1}
          aria-label="Fechar"
          onClick={() => setOpen(false)}
          className={cn(
            "absolute inset-0 bg-ink/40 transition-opacity duration-300",
            open ? "opacity-100" : "opacity-0",
          )}
        />
        <div
          className={cn(
            "absolute inset-y-0 left-0 flex w-[260px] flex-col bg-sidebar transition-transform duration-[380ms] ease-[var(--ease-drawer)]",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="flex items-center justify-between px-6 pt-5 pb-6">
            <Logo />
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Fechar o menu"
              className="grid size-10 place-items-center text-sidebar-ink"
            >
              <Icon name="close" />
            </button>
          </div>
          <div className="px-3">
            <Nav onNavigate={() => setOpen(false)} />
          </div>
          <SidebarFooter />
        </div>
      </div>

      <main className="min-w-0">
        <LinaChatProvider>{children}</LinaChatProvider>
      </main>
    </div>
  );
}
