import { PageHeader } from "@/components/ui/page-header";
import { sessionUser } from "@/lib/session";
import { getFaqInfo, listFaqDrafts } from "../services/faq-drafts.service";
import { DraftsBoard } from "./drafts-board";

export async function DraftsPage() {
  const [drafts, faq, user] = await Promise.all([
    listFaqDrafts(),
    // Sem o FAQ a tela ainda serve para revisar; só a previsão da versão some
    getFaqInfo().catch(() => null),
    sessionUser(),
  ]);

  return (
    <div className="mx-auto w-full max-w-[1480px] space-y-5 px-4 pt-6 pb-12 sm:px-7">
      <PageHeader title="Rascunhos do FAQ">
        Respostas da equipe que podem virar item oficial. Nada daqui chega à
        Lina antes de alguém revisar, aprovar e publicar.
      </PageHeader>
      <DraftsBoard drafts={drafts} faq={faq} canEdit={user?.admin === true} />
    </div>
  );
}
