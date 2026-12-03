"use client";

import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { flushSync } from "react-dom";
import { Icon } from "@/components/ui/icon";
import { morph, navigateWithMorph } from "@/features/assistant/lib/morph";
import { cn } from "@/lib/cn";

const SUGESTOES = [
  "Qual é o prazo para pedir o resgate?",
  "Quais são as taxas?",
  "Qual é o aporte mínimo?",
];

export function HeroAsk({ today }: { today: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [date, setDate] = useState(today);
  const [flying, setFlying] = useState(false);
  const ready = q.trim().length >= 3;

  useEffect(() => {
    router.prefetch("/chat");
  }, [router]);

  // Marca que a capa está ativa. O Next guarda a home escondida ao navegar, então o
  // CSS não pode olhar para [data-hero]: o efeito some junto quando a home sai de cena.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.home = "";
    return () => {
      delete root.dataset.home;
    };
  }, []);

  const go = (question: string) => {
    const params = new URLSearchParams({ q: question.trim() });
    if (date !== today) params.set("data", date);
    flushSync(() => {
      setQ(question);
      setFlying(true);
    });
    const root = document.documentElement;
    const href = `/chat?${params}`;
    if (
      !document.startViewTransition ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      router.push(href);
      return;
    }
    root.classList.add("hero-leaving");
    window.setTimeout(() => {
      root.classList.add("vt-hero");
      const vt = navigateWithMorph(router, href, "[data-first-q]", 1500, () => {
        root.classList.remove("hero-leaving");
        delete root.dataset.home;
      });
      const done = () => root.classList.remove("vt-hero", "hero-leaving");
      if (vt) vt.finished.finally(done);
      else done();
    }, 290);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (ready) go(q);
  };

  return (
    <div className="w-full max-w-[680px]">
      <form
        onSubmit={submit}
        style={morph("lina-composer", "lina-part")}
        className="relative rounded-[18px] bg-surface p-2 text-left shadow-[0_24px_60px_-24px_rgb(0_0_0/0.45)]"
      >
        {flying ? (
          <span
            aria-hidden="true"
            style={morph("lina-q-first", "lina-part")}
            className="pointer-events-none absolute top-[18px] left-5 max-w-[calc(100%-40px)] truncate text-[17px] text-ink"
          >
            {q}
          </span>
        ) : null}
        <label htmlFor="hero-q" className="sr-only">
          Sua pergunta sobre o fundo
        </label>
        <textarea
          id="hero-q"
          rows={2}
          value={q}
          onChange={(e) => setQ(e.target.value.slice(0, 500))}
          onFocus={() => router.prefetch("/chat")}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              if (ready) go(q);
            }
          }}
          placeholder="Pergunte qualquer coisa sobre o fundo…"
          className={cn(
            "block w-full resize-none bg-transparent px-3 pt-2.5 text-[17px] text-ink outline-none placeholder:text-ink-faint",
            flying && "text-transparent",
          )}
        />
        <div className="mt-1 flex items-center gap-2 px-1 pb-0.5">
          <label className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-3 text-[13px] text-ink-soft transition-colors hover:bg-surface-2">
            <Icon name="calendar" size={15} />
            <span className="max-sm:hidden">Regras de</span>
            <input
              type="date"
              value={date}
              min="2026-01-01"
              max="2027-12-31"
              onChange={(e) => e.target.value && setDate(e.target.value)}
              className="bg-transparent text-ink outline-none"
              aria-label="Data das regras"
            />
          </label>
          <button
            type="submit"
            disabled={!ready}
            aria-label="Perguntar à Lina"
            className={cn(
              "ml-auto grid size-10 place-items-center rounded-full bg-teal text-on-accent transition-[opacity,transform] duration-150 active:scale-95",
              !ready && "opacity-35",
            )}
          >
            <Icon name="arrowUpRight" size={19} />
          </button>
        </div>
      </form>
      <ul className="mt-4 flex flex-wrap justify-center gap-2">
        {SUGESTOES.map((s) => (
          <li key={s}>
            <button
              type="button"
              onClick={() => go(s)}
              className="hero-copy inline-flex h-9 items-center rounded-full border border-on-accent/30 bg-on-accent/15 px-3.5 text-[13.5px] text-on-accent backdrop-blur-md transition-colors hover:bg-on-accent/25"
            >
              {s}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
