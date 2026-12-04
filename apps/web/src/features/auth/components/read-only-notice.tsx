"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";

const KEY = "lina:modo-leitura";

/** Dispensar vale só para esta sessão do navegador: na próxima visita a faixa volta. */
export function ReadOnlyNotice({ signedIn }: { signedIn: boolean }) {
  const pathname = usePathname();
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    try {
      setHidden(sessionStorage.getItem(KEY) === "1");
    } catch {}
  }, []);

  // Na tela de entrar a faixa só repetiria o que a página já pede
  if (hidden || pathname.startsWith("/equipe/entrar")) return null;
  return (
    <ReadOnlyBar
      signedIn={signedIn}
      back={pathname}
      onDismiss={() => {
        setHidden(true);
        try {
          sessionStorage.setItem(KEY, "1");
        } catch {}
      }}
    />
  );
}

export function ReadOnlyBar({
  signedIn,
  back,
  onDismiss,
}: {
  signedIn: boolean;
  back: string;
  onDismiss: () => void;
}) {
  return (
    <section
      aria-label="Modo leitura"
      className="animate-fade border-border border-b bg-surface-2"
    >
      <div className="flex items-start gap-3 px-4 py-2.5 sm:items-center sm:px-8">
        <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-teal-soft text-teal sm:mt-0">
          <Icon name="eye" size={14} />
        </span>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-2">
          <p className="min-w-[min(100%,240px)] flex-1 text-[13px] text-ink-soft leading-snug">
            <strong className="mr-1.5 font-medium text-ink">
              Modo leitura
            </strong>
            {signedIn ? (
              <span>
                Sua conta não é da equipe de compliance. Dá para ver tudo, mas
                as ações ficam travadas.
              </span>
            ) : (
              <span>
                Você está vendo o console da equipe. Para responder
                encaminhamentos e mudar configurações, entre com uma conta da
                equipe.
              </span>
            )}
          </p>
          {signedIn ? null : (
            <Link
              href={`/equipe/entrar?volta=${encodeURIComponent(back)}`}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-inverse px-3.5 font-medium text-[13px] text-on-inverse transition-[scale] duration-150 active:scale-[0.97]"
            >
              Entrar
              <Icon name="arrowRight" size={14} />
            </Link>
          )}
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dispensar aviso"
          title="Dispensar até fechar o navegador"
          className="-my-1 -mr-2 grid size-8 shrink-0 place-items-center rounded-full text-ink-faint transition-colors hover:bg-surface-3 hover:text-ink"
        >
          <Icon name="close" size={15} />
        </button>
      </div>
    </section>
  );
}
