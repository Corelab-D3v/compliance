import Link from "next/link";
import { Suspense } from "react";
import { LinaFace } from "@/components/ui/lina";
import { LoginForm } from "./login-form";

export function LoginPage({ team = true }: { team?: boolean }) {
  return (
    <div className="grid min-h-[calc(100dvh-60px)] place-items-center px-4 py-10">
      <div className="w-full max-w-[400px]">
        <LinaFace size={52} />
        <h1 className="display mt-5 text-[30px] text-ink leading-[1.1]">
          {team ? "Entrar na área da equipe" : "Entrar na sua conta"}
        </h1>
        <p className="mt-2 text-[14px] text-ink-soft leading-relaxed">
          {team
            ? "Ver a fila, os incidentes e as avaliações é aberto. Para resolver um encaminhamento, publicar um documento ou mudar a configuração da Lina, entre com a conta de administrador."
            : "Não precisa de conta para falar com a Lina. Entrando, suas conversas ficam guardadas para ver em qualquer aparelho, e você pode baixar ou apagar seus dados quando quiser."}
        </p>
        <div className="mt-7 rounded-[16px] border border-border bg-surface p-5 sm:p-6">
          <Suspense>
            <LoginForm team={team} />
          </Suspense>
        </div>
        <p className="mt-5 text-center text-[13px] text-ink-faint">
          {team ? "É cotista? " : "Prefere não entrar? "}
          <Link href="/chat" className="text-teal hover:underline">
            Fale com a Lina sem conta
          </Link>
        </p>
      </div>
    </div>
  );
}
