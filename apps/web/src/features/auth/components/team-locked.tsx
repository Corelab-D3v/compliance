"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/ui/icon";

const BARS = [22, 30, 18, 46, 38, 52, 34, 60, 44, 70, 56, 82];
const ROWS = ["a", "b", "c", "d", "e"];

function Preview() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none blur-[7px] saturate-50"
    >
      <div className="h-3.5 w-28 rounded-full bg-surface-3" />
      <div className="mt-3 h-9 w-[420px] max-w-full rounded-[10px] bg-surface-3" />
      <div className="mt-8 grid gap-4 sm:grid-cols-4">
        {["1", "2", "3", "4"].map((k) => (
          <div key={k} className="rounded-[14px] border border-border p-5">
            <div className="h-3 w-20 rounded-full bg-surface-3" />
            <div className="mt-4 h-8 w-16 rounded-[8px] bg-ink-faint/40" />
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="flex h-64 items-end gap-2 rounded-[14px] border border-border p-6">
          {BARS.map((h) => (
            <div
              key={h}
              className="flex-1 rounded-t-[4px] bg-teal/50"
              style={{ height: `${h}%` }}
            />
          ))}
        </div>
        <div className="space-y-3 rounded-[14px] border border-border p-6">
          {ROWS.map((k) => (
            <div key={k} className="flex items-center gap-3">
              <div className="size-8 rounded-full bg-surface-3" />
              <div className="h-3 flex-1 rounded-full bg-surface-3" />
              <div className="h-3 w-10 rounded-full bg-orange/40" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TeamLocked({ email }: { email?: string | null }) {
  const pathname = usePathname();
  const signedIn = email !== undefined;
  return (
    <div className="relative mx-auto w-full max-w-[1480px] overflow-hidden px-4 pt-6 pb-14 sm:px-8 sm:pt-8">
      <Preview />
      <div className="absolute inset-0 bg-linear-to-b from-bg/40 via-bg/70 to-bg" />
      <div className="absolute inset-x-4 top-24 flex justify-center sm:top-32">
        <section
          aria-labelledby="equipe-trancada"
          className="w-full max-w-[440px] animate-[fade-in_320ms_var(--ease-out)_both] rounded-[20px] border border-border bg-surface p-7 text-center shadow-[var(--shadow-card)]"
        >
          <span className="mx-auto grid size-14 place-items-center rounded-full bg-teal-soft text-teal">
            <Icon name="lock" size={24} />
          </span>
          <h1
            id="equipe-trancada"
            className="mt-4 font-semibold text-[20px] text-ink"
          >
            Área restrita à equipe de compliance
          </h1>
          <p className="mt-2 text-[14.5px] text-ink-soft leading-relaxed">
            {signedIn ? (
              <>
                A conta {email ? <strong>{email}</strong> : "atual"} não é da
                equipe. Entre com uma conta de administrador para ver a fila, as
                respostas, a segurança e a configuração.
              </>
            ) : (
              <>
                A fila, as respostas auditadas, a segurança e a configuração
                ficam só com a equipe. Entre com uma conta de administrador.
              </>
            )}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-2.5">
            <Link
              href={`/equipe/entrar?volta=${encodeURIComponent(pathname)}`}
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-teal px-5 font-medium text-[14px] text-on-accent transition-[background-color,scale] duration-150 hover:bg-teal-strong active:scale-[0.97]"
            >
              Entrar como equipe
              <Icon name="arrowRight" size={15} />
            </Link>
            <Link
              href="/chat"
              className="inline-flex h-10 items-center rounded-full border border-border px-5 text-[14px] text-ink-soft transition-[background-color,scale] duration-150 hover:bg-surface-2 hover:text-ink active:scale-[0.97]"
            >
              Voltar ao chat
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
