"use client";

import Image from "next/image";
import { type ReactNode, useEffect, useState } from "react";
import {
  ChatPanel,
  type LinaSuggestion,
} from "@/features/assistant/components/chat-panel";
import { cn } from "@/lib/cn";

const KEY = "lina-painel";

/** Coluna do início com o painel da Lina, que pode ser recolhido; o conteúdo ocupa o espaço livre. */
export function HomeLayout({
  children,
  suggestions,
}: {
  children: ReactNode;
  suggestions?: LinaSuggestion[];
}) {
  const [open, setOpen] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem(KEY) === "recolhido") setOpen(false);
    } catch {}
  }, []);

  const set = (v: boolean) => {
    setOpen(v);
    try {
      localStorage.setItem(KEY, v ? "aberto" : "recolhido");
    } catch {}
  };

  return (
    <>
      <div
        className={cn(
          "mt-1 grid transition-[grid-template-columns,column-gap] duration-300 ease-[var(--ease-out)] max-xl:gap-6",
          open
            ? "xl:grid-cols-[minmax(0,1fr)_390px] xl:gap-x-6"
            : "xl:grid-cols-[minmax(0,1fr)_0px] xl:gap-x-0",
        )}
      >
        <div className="min-w-0">{children}</div>
        <ChatPanel
          open={open}
          onClose={() => set(false)}
          suggestions={suggestions}
        />
      </div>

      <button
        type="button"
        onClick={() => set(true)}
        aria-controls="painel-lina"
        aria-expanded={open}
        aria-hidden={open}
        tabIndex={open ? -1 : 0}
        className={cn(
          "fixed right-6 bottom-6 z-40 flex h-14 items-center gap-3 rounded-full bg-teal-strong py-2 pr-6 pl-2 text-[15px] text-on-accent shadow-[0_14px_30px_-14px_var(--ink)] transition-[opacity,transform] duration-200 ease-[var(--ease-out)] active:scale-[0.97]",
          open
            ? "pointer-events-none translate-y-3 opacity-0"
            : "translate-y-0 opacity-100",
        )}
      >
        <Image
          src="/lina/rosto.webp"
          alt=""
          width={40}
          height={40}
          className="size-10 rounded-full bg-peach object-cover object-top"
        />
        Falar com a Lina
      </button>
    </>
  );
}
