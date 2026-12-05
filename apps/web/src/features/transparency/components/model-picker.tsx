"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useRef, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";

export type PickItem = {
  id: string;
  model: string;
  version: string;
  mode: string;
  date: string;
  ok: number;
  total: number;
};

const KEEP = "lina:seletor-topo";
const COLORS = ["var(--series-1)", "var(--series-4)"];
const NAMES = ["Modelo A", "Modelo B"];

const hrefOf = (ids: string[]) =>
  `/avaliacoes/comparar?${ids.map((id) => `rodada=${id}`).join("&")}`;

const score = (it: Pick<PickItem, "ok" | "total">) =>
  it.total ? Math.round((it.ok / it.total) * 100) : 0;

function Slot({
  i,
  slot,
  pair,
  groups,
  busy,
  go,
}: {
  i: number;
  slot: PickItem;
  pair: string[];
  groups: [string, PickItem[]][];
  busy: boolean;
  go: (href: string) => void;
}) {
  const box = useRef<HTMLDetailsElement>(null);

  useEffect(() => {
    const close = () => {
      if (box.current?.open) box.current.open = false;
    };
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || !box.current?.open) return;
      close();
      box.current.querySelector("summary")?.focus();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, []);

  const next = (id: string) =>
    pair.map((cur, k) => (k === i ? id : cur === id ? slot.id : cur));

  return (
    <details ref={box} className="group/pick relative min-w-0">
      <summary
        aria-label={`${NAMES[i]}: ${slot.model} ${slot.version}. Trocar`}
        className="press flex cursor-pointer list-none items-center gap-3 rounded-[14px] border border-border bg-surface px-4 py-3 transition-colors hover:border-ink-faint group-open/pick:border-teal [&::-webkit-details-marker]:hidden"
      >
        <span
          aria-hidden="true"
          className="h-9 w-1 shrink-0 rounded-full"
          style={{ background: COLORS[i] }}
        />
        <span className="min-w-0 flex-1">
          <span className="block text-[12px] text-ink-faint">{NAMES[i]}</span>
          <span className="block truncate font-medium text-[15.5px] text-ink">
            {slot.model}
          </span>
          <span className="block truncate text-[12.5px] text-ink-soft">
            <span>{slot.version}</span>
            {slot.version ? " · " : null}
            <span>{slot.mode}</span>
          </span>
        </span>
        <span className="text-right">
          <span className="block font-semibold text-[20px] text-ink tabular-nums">
            {score(slot)}%
          </span>
          <span className="block text-[12px] text-ink-faint tabular-nums">
            {`${slot.ok}/${slot.total}`}
          </span>
        </span>
        {busy ? (
          <span
            aria-hidden="true"
            className="size-4 shrink-0 animate-spin rounded-full border-2 border-border border-t-teal"
          />
        ) : (
          <Icon
            name="chevronDown"
            size={16}
            className="shrink-0 text-ink-faint transition-transform duration-200 group-open/pick:rotate-180"
          />
        )}
      </summary>
      <div
        aria-hidden="true"
        className="fixed inset-0 z-20 animate-[fade_160ms_var(--ease-out)_both] bg-inverse/30 sm:hidden"
      />
      <div className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(420px,60vh)] origin-top animate-[fade-in_160ms_var(--ease-out)_both] overflow-y-auto overscroll-contain rounded-[14px] border border-border bg-surface p-1.5 shadow-[var(--shadow-card)] max-sm:fixed max-sm:inset-x-4 max-sm:top-auto max-sm:bottom-4">
        {groups.map(([model, items]) => (
          <div key={model} className="py-1">
            <p className="px-2.5 pt-1 pb-1.5 font-medium text-[11.5px] text-ink-faint uppercase tracking-[0.06em]">
              {model}
            </p>
            <ul>
              {items.map((it) => {
                const on = it.id === slot.id;
                const href = hrefOf(next(it.id));
                return (
                  <li key={it.id}>
                    <Link
                      href={href}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      onClick={(e) => {
                        e.preventDefault();
                        if (box.current) box.current.open = false;
                        if (!on) go(href);
                      }}
                      className="flex items-center gap-3 rounded-[10px] px-2.5 py-2 transition-colors hover:bg-surface-2 aria-[current]:bg-teal-soft"
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] text-ink">
                          <span>{it.version}</span>
                          {it.version ? " · " : null}
                          <span>{it.mode}</span>
                        </span>
                        <span className="block text-[12px] text-ink-faint">
                          <span>{it.date}</span>
                          {pair.includes(it.id) && !on ? (
                            <>
                              {" · "}
                              <span>no outro lado</span>
                            </>
                          ) : null}
                        </span>
                      </span>
                      <span className="w-[72px] shrink-0">
                        <span className="block text-right font-medium text-[13px] text-ink tabular-nums">
                          {score(it)}%
                        </span>
                        <span className="mt-1 block h-1 overflow-hidden rounded-full bg-surface-3">
                          <span
                            className="block h-full rounded-full bg-teal"
                            style={{ width: `${score(it)}%` }}
                          />
                        </span>
                      </span>
                      <Icon
                        name="check"
                        size={15}
                        className={cn("shrink-0 text-teal", !on && "invisible")}
                      />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </details>
  );
}

export function ModelPicker({
  items,
  slots,
  children,
}: {
  items: PickItem[];
  slots: PickItem[];
  children: ReactNode;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const byModel = new Map<string, PickItem[]>();
  for (const it of items)
    byModel.set(it.model, [...(byModel.get(it.model) ?? []), it]);
  const groups = [...byModel.entries()];
  const pair = slots.map((s) => s.id);
  const anchor = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let top: string | null = null;
    try {
      top = sessionStorage.getItem(KEEP);
      sessionStorage.removeItem(KEEP);
    } catch {}
    if (top == null || !anchor.current) return;
    const y = anchor.current.getBoundingClientRect().top - Number(top);
    if (Math.abs(y) > 4) window.scrollBy({ top: y, behavior: "instant" });
  }, []);

  const go = (href: string) => {
    try {
      const top = anchor.current?.getBoundingClientRect().top;
      if (top != null) sessionStorage.setItem(KEEP, String(top));
    } catch {}
    start(() => router.push(href, { scroll: false }));
  };

  return (
    <div className="space-y-6">
      <div ref={anchor} className="grid gap-3 sm:grid-cols-2">
        {slots.map((slot, i) => (
          <Slot
            key={NAMES[i]}
            i={i}
            slot={slot}
            pair={pair}
            groups={groups}
            busy={pending}
            go={go}
          />
        ))}
      </div>
      <div
        aria-busy={pending}
        className={cn(
          "space-y-6 transition-opacity duration-200",
          pending && "pointer-events-none opacity-45",
        )}
      >
        {children}
      </div>
    </div>
  );
}
