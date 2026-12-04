"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import { outlineButton, solidButton } from "@/components/ui/page-header";

/** API fora ou no limite (429): mostra o erro em vez de uma tela vazia que parece "sem dados". */
export function ErrorState({
  retry,
  home,
}: {
  retry: () => void;
  home: string;
}) {
  const [trying, setTrying] = useState(false);
  return (
    <div className="mx-auto grid w-full max-w-[880px] items-center gap-8 px-4 py-16 sm:grid-cols-[auto_1fr] sm:px-7 lg:py-24">
      <span
        aria-hidden="true"
        className="mx-auto grid size-28 animate-[fade-in_400ms_var(--ease-out)_both] place-items-center rounded-[28px] bg-orange-soft text-orange max-sm:size-20 max-sm:rounded-[22px]"
      >
        <Icon name="alert" size={44} />
      </span>
      <div role="alert" className="max-sm:text-center">
        <p className="text-[13px] text-ink-faint">Algo não respondeu</p>
        <h1 className="display mt-1.5 text-[clamp(26px,3vw,36px)] text-ink leading-[1.1]">
          Não deu para carregar esta página agora
        </h1>
        <p className="mt-3 max-w-[52ch] text-[15px] text-ink-soft leading-relaxed max-sm:mx-auto">
          Pode ser muita gente pedindo ao mesmo tempo ou um serviço reiniciando.
          Em geral volta em alguns segundos. Nada do que você fez se perdeu.
        </p>
        <div className="mt-6 flex flex-wrap gap-2 max-sm:justify-center">
          <button
            type="button"
            onClick={() => {
              setTrying(true);
              retry();
              setTimeout(() => setTrying(false), 1500);
            }}
            className={solidButton}
          >
            <Icon
              name="refresh"
              size={16}
              className={trying ? "animate-spin" : undefined}
            />
            Tentar de novo
          </button>
          <Link href={home} className={outlineButton}>
            Voltar ao início
          </Link>
        </div>
      </div>
    </div>
  );
}
