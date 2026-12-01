"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from "react";
import { Icon } from "@/components/ui/icon";
import { LinaFace } from "@/components/ui/lina";
import { LinaChatProvider } from "@/features/assistant/hooks/use-lina-chat";
import {
  getNavCounts,
  type NavCounts,
} from "@/features/dashboard/services/nav-counts.action";
import { cn } from "@/lib/cn";
import { NAV, type NavItem } from "./nav";
import { TopBar } from "./top-bar";

const KEY = "lina:sidebar";

const isActive = (pathname: string, href: string) =>
  href === "/" ? pathname === "/" : pathname.startsWith(href);

function Logo({ rail }: { rail?: boolean }) {
  return (
    <Link
      href="/"
      className="flex items-center gap-2.5 rounded-[10px] outline-offset-4"
      aria-label="Lina, início"
    >
      <span className="grid size-9 shrink-0 place-items-center rounded-[10px] bg-sidebar-2 ring-1 ring-sidebar-ink/15">
        <span className="serif text-[22px] text-sidebar-ink leading-none">
          L
        </span>
      </span>
      <span
        className={cn(
          "min-w-0 leading-tight transition-opacity duration-150",
          rail && "rail:pointer-events-none rail:opacity-0",
        )}
      >
        <span className="serif block text-[21px] text-sidebar-ink">Lina</span>
        <span className="block whitespace-nowrap text-[11px] text-sidebar-ink-soft">
          Compliance em português
        </span>
      </span>
    </Link>
  );
}

function Count({
  n,
  tone,
  active,
}: {
  n: number;
  tone: "orange" | "soft";
  active: boolean;
}) {
  if (n <= 0) return null;
  return (
    <span
      className={cn(
        "ml-auto grid h-5 min-w-5 place-items-center rounded-full px-1.5 font-medium text-[11px] tabular-nums rail:hidden",
        tone === "orange"
          ? "bg-orange text-on-accent"
          : active
            ? "bg-surface-3 text-ink-soft"
            : "bg-sidebar-ink/15 text-sidebar-ink",
      )}
    >
      {n > 99 ? "99+" : n}
    </span>
  );
}

function Item({
  item,
  active,
  count,
  onNavigate,
}: {
  item: NavItem;
  active: boolean;
  count: number;
  onNavigate?: () => void;
}) {
  return (
    <li className="group/item relative">
      <Link
        href={item.href}
        onClick={onNavigate}
        aria-current={active ? "page" : undefined}
        aria-label={item.label}
        className={cn(
          "relative flex h-10 items-center gap-3 rounded-[10px] px-3 text-[14px] transition-colors duration-150",
          active
            ? "bg-surface font-medium text-ink shadow-[0_1px_0_rgb(0_0_0/0.08)]"
            : "text-sidebar-ink/85 hover:bg-sidebar-2 hover:text-sidebar-ink",
        )}
      >
        <Icon
          name={item.icon}
          size={19}
          strokeWidth={active ? 2 : 1.7}
          className={active ? "text-teal" : undefined}
        />
        <span className="truncate transition-opacity duration-150 rail:opacity-0">
          {item.label}
        </span>
        <Count
          n={count}
          tone={item.count === "pending" ? "orange" : "soft"}
          active={active}
        />
        {count > 0 ? (
          <span className="absolute top-2 left-7 hidden size-2 rounded-full bg-orange ring-2 ring-sidebar rail:block" />
        ) : null}
      </Link>
      <span
        role="tooltip"
        className="pointer-events-none absolute top-1/2 left-[calc(100%+12px)] z-50 hidden -translate-y-1/2 whitespace-nowrap rounded-[8px] bg-ink px-2.5 py-1.5 text-[12.5px] text-on-accent opacity-0 shadow-lg transition-opacity duration-150 group-hover/item:opacity-100 rail:block"
      >
        {item.label}
        {count > 0 ? ` · ${count}` : ""}
      </span>
    </li>
  );
}

function NavList({
  pathname,
  counts,
  onNavigate,
}: {
  pathname: string;
  counts: NavCounts;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Menu principal" className="space-y-5">
      {NAV.map((g) => (
        <div key={g.label}>
          <p className="relative mb-1.5 h-4 px-3 text-[10.5px] text-sidebar-ink-soft/80 uppercase tracking-[0.14em]">
            <span className="whitespace-nowrap transition-opacity duration-150 rail:opacity-0">
              {g.label}
            </span>
            <span className="absolute inset-x-3 top-1/2 hidden h-px bg-sidebar-ink/15 rail:block" />
          </p>
          <ul className="space-y-0.5">
            {g.items.map((item) => (
              <Item
                key={item.href}
                item={item}
                active={isActive(pathname, item.href)}
                count={item.count ? counts[item.count] : 0}
                onNavigate={onNavigate}
              />
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function ActiveNav(props: { counts: NavCounts; onNavigate?: () => void }) {
  return <NavList pathname={usePathname()} {...props} />;
}

// usePathname é dado de runtime: fica em Suspense para não travar a casca estática
function Nav(props: { counts: NavCounts; onNavigate?: () => void }) {
  return (
    <Suspense fallback={<NavList pathname="" {...props} />}>
      <ActiveNav {...props} />
    </Suspense>
  );
}

function AskLina({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <Link
      href="/chat"
      onClick={onNavigate}
      aria-label="Perguntar à Lina"
      className="group/ask flex items-center gap-3 rounded-[14px] bg-sidebar-2 p-2.5 ring-1 ring-sidebar-ink/10 transition-colors duration-150 hover:bg-sidebar-2/70 rail:justify-center rail:bg-transparent rail:p-0 rail:ring-0"
    >
      <LinaFace size={36} className="ring-sidebar-2" />
      <span className="min-w-0 flex-1 leading-tight rail:hidden">
        <span className="block whitespace-nowrap text-[13px] text-sidebar-ink">
          Pergunte à Lina
        </span>
        <span className="block whitespace-nowrap text-[12px] text-sidebar-ink-soft">
          Resposta com a fonte
        </span>
      </span>
      <Icon
        name="arrowRight"
        size={16}
        className="text-sidebar-ink-soft transition-transform duration-150 group-hover/ask:translate-x-0.5 rail:hidden"
      />
    </Link>
  );
}

function useCounts() {
  const [counts, setCounts] = useState<NavCounts>({
    pending: 0,
    incidents: 0,
  });
  useEffect(() => {
    getNavCounts()
      .then(setCounts)
      .catch(() => {});
  }, []);
  return counts;
}

function useRail() {
  const [rail, setRail] = useState(false);
  useEffect(() => {
    setRail(document.documentElement.dataset.sidebar === "collapsed");
  }, []);
  const toggle = useCallback(() => {
    setRail((v) => {
      const next = !v;
      const root = document.documentElement;
      if (next) root.dataset.sidebar = "collapsed";
      else delete root.dataset.sidebar;
      try {
        localStorage.setItem(KEY, next ? "collapsed" : "open");
      } catch {}
      return next;
    });
  }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        toggle();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [toggle]);
  return [rail, toggle] as const;
}

export function AppShell({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [rail, toggleRail] = useRail();
  const counts = useCounts();

  return (
    <div className="min-h-dvh transition-[padding] duration-200 ease-[var(--ease-out)] lg:pl-[var(--sidebar-w)]">
      <aside
        data-rail
        className="fixed inset-y-0 left-0 z-30 hidden w-[var(--sidebar-w)] flex-col bg-sidebar transition-[width] duration-200 ease-[var(--ease-out)] lg:flex"
        style={{ viewTransitionName: "site-sidebar" }}
      >
        <div className="flex h-[68px] items-center px-5">
          <Logo rail />
        </div>
        <button
          type="button"
          onClick={toggleRail}
          aria-label={rail ? "Expandir o menu" : "Recolher o menu"}
          aria-expanded={!rail}
          title={`${rail ? "Expandir" : "Recolher"} o menu (Ctrl + B)`}
          className="absolute top-[22px] -right-3 z-10 grid size-6 place-items-center rounded-full border border-border bg-surface text-ink-soft shadow-sm transition-[color,transform] duration-150 hover:text-ink active:scale-[0.92]"
        >
          <Icon
            name="chevronDown"
            size={14}
            strokeWidth={2}
            className="rotate-90 transition-transform duration-200 rail:-rotate-90"
          />
        </button>
        <div className="mt-3 flex-1 overflow-y-auto overflow-x-hidden px-3 [scrollbar-width:none] rail:overflow-visible rail:px-4">
          <Nav counts={counts} />
        </div>
        <div className="space-y-3 p-3 pb-4">
          <AskLina />
          <div className="flex items-center gap-2.5 border-sidebar-ink/10 border-t px-1.5 pt-3 rail:justify-center rail:px-0">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-sidebar-ink/15 font-medium text-[11.5px] text-sidebar-ink">
              VC
            </span>
            <span className="min-w-0 leading-tight rail:hidden">
              <span className="block whitespace-nowrap text-[13px] text-sidebar-ink">
                Visitante
              </span>
              <span className="block whitespace-nowrap text-[11.5px] text-sidebar-ink-soft">
                Demonstração, sem login
              </span>
            </span>
          </div>
        </div>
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
          className="relative grid size-10 place-items-center rounded-[10px] text-sidebar-ink"
        >
          <Icon name="menu" />
          {counts.pending > 0 ? (
            <span className="absolute top-2 right-2 size-2 rounded-full bg-orange ring-2 ring-sidebar" />
          ) : null}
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
            "absolute inset-y-0 left-0 flex w-[280px] flex-col bg-sidebar transition-transform duration-[380ms] ease-[var(--ease-drawer)]",
            open ? "translate-x-0" : "-translate-x-full",
          )}
        >
          <div className="flex h-16 items-center justify-between px-5">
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
          <div className="mt-2 flex-1 overflow-y-auto px-3">
            <Nav counts={counts} onNavigate={() => setOpen(false)} />
          </div>
          <div className="p-3 pb-5">
            <AskLina onNavigate={() => setOpen(false)} />
          </div>
        </div>
      </div>

      <main className="min-w-0">
        <TopBar pending={counts.pending} />
        <LinaChatProvider>{children}</LinaChatProvider>
      </main>
    </div>
  );
}
