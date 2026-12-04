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

        <div className="mt-6">
          <SettingsForm initial={data} canEdit={canEdit} />
        </div>
      </div>
    </div>
  );
}
