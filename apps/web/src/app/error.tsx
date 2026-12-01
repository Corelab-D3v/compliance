"use client";

import { Icon } from "@/components/ui/icon";
import { outlineButton } from "@/components/ui/page-header";

// API fora ou no limite (429): mostra o erro em vez de uma tela vazia que parece "sem dados"
export default function ErrorPage({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <div className="card flex flex-col items-start gap-4 p-6" role="alert">
        <span className="grid size-10 place-items-center rounded-xl bg-surface-2 text-orange">
          <Icon name="alert" size={20} />
        </span>
        <p className="text-[15px] text-ink">
          Não deu para carregar agora. Tente de novo em instantes.
        </p>
        <button type="button" onClick={() => retry()} className={outlineButton}>
          <Icon name="refresh" size={16} />
          Tentar de novo
        </button>
      </div>
    </div>
  );
}
