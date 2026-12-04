import Link from "next/link";
import { Icon } from "@/components/ui/icon";
import { sessionUser } from "@/lib/session";
import { getAssistantSettings } from "../services/settings.service";
import { SettingsForm } from "./settings-form";

export async function SettingsPage() {
  const [data, user] = await Promise.all([
    getAssistantSettings(),
    sessionUser(),
  ]);
  const canEdit = user?.admin === true;

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <div className="mx-auto max-w-[860px]">
        <header>
          <p className="text-[13px] text-ink-faint">Assistente</p>
          <h1 className="display mt-1.5 text-[clamp(26px,2.6vw,34px)] text-ink leading-[1.1]">
            Configuração da Lina
          </h1>
          <p className="mt-2 max-w-[70ch] text-[14px] text-ink-soft">
            Como ela busca nos documentos e qual modelo responde. A mudança vale
            a partir da próxima pergunta, sem reiniciar nada.
          </p>
        </header>

        {!canEdit ? (
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface-2 px-5 py-3.5">
            <p className="flex items-center gap-2.5 text-[13.5px] text-ink-soft">
              <Icon name="eye" size={16} className="shrink-0 text-ink-faint" />
              {user
                ? "Você está vendo a configuração atual. Só administradores podem mudar."
                : "Você está vendo a configuração atual. Para mudar, entre com uma conta de administrador."}
            </p>
            {!user ? (
              <Link
                href="/equipe/entrar?volta=/equipe/configuracao"
                className="inline-flex h-8 items-center rounded-full bg-inverse px-3.5 font-medium text-[13px] text-on-inverse"
              >
                Entrar
              </Link>
            ) : null}
          </div>
        ) : null}

        <div className="mt-6">
          <SettingsForm initial={data} canEdit={canEdit} />
        </div>
      </div>
    </div>
  );
}
