import { PageHeader } from "@/components/ui/page-header";
import { todayInSaoPaulo } from "@/lib/documents";
import { listDocuments } from "../services/documents.service";
import { DocumentsGrid } from "./documents-grid";
import { UploadButton } from "./upload-card";

/** Documentos oficiais: cada versão é um card; a vigência vem das datas do próprio documento. */
export async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const docs = await listDocuments().catch(() => null);
  const today = todayInSaoPaulo();

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <PageHeader
        title="Documentos oficiais"
        eyebrow={
          docs
            ? `${docs.filter((d) => d.active).length} versões ativas · a Lina só cita a versão que valia na data da pergunta`
            : undefined
        }
        action={<UploadButton />}
      >
        A base da Estrutura Horizonte (fictícia). Cada versão fica guardada com
        o período em que valeu, para conferir o que a regra dizia em qualquer
        data.
      </PageHeader>
      <div className="mt-7">
        {docs ? (
          <DocumentsGrid
            docs={docs.toSorted(
              (a, b) =>
                Number(b.active) - Number(a.active) ||
                b.validFrom.localeCompare(a.validFrom),
            )}
            today={today}
            initialQuery={typeof sp.q === "string" ? sp.q : ""}
          />
        ) : (
          <p className="text-ink-soft">
            Não consegui carregar os documentos agora. Tente de novo em alguns
            segundos.
          </p>
        )}
      </div>
    </div>
  );
}
