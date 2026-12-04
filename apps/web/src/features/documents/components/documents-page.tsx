import { connection } from "next/server";
import { LockedAction } from "@/components/ui/locked-action";
import { AdminOnly } from "@/features/auth/components/admin-only";
import { todayInSaoPaulo } from "@/lib/documents";
import { byTitle, vigenciaOf } from "@/lib/vigencia";
import { listDocuments } from "../services/documents.service";
import type { OfficialDocument } from "../types";
import { type DocFamily, DocumentsTable } from "./documents-table";
import { UploadButton } from "./upload-card";

function currentOf(versions: OfficialDocument[], today: string) {
  return (
    versions.find((v) => vigenciaOf(v, today) === "vigente") ??
    versions.find((v) => vigenciaOf(v, today) === "futuro") ??
    versions.at(-1) ??
    versions[0]
  );
}

export async function DocumentsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const docs = await listDocuments().catch(() => null);
  await connection();
  const today = todayInSaoPaulo();

  const families: DocFamily[] = docs
    ? byTitle(docs).map((versions) => {
        const current = currentOf(versions, today);
        return {
          title: current.title,
          current,
          status: vigenciaOf(current, today),
          versions: versions.length,
          lastChange: versions
            .map((v) => v.createdAt)
            .toSorted()
            .at(-1) as string,
        };
      })
    : [];

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-10 pb-20 sm:px-8 lg:pt-14">
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h1 className="display text-[clamp(30px,3.4vw,42px)] text-ink leading-[1.05]">
            Documentos oficiais
          </h1>
          <p className="mt-3 max-w-[62ch] text-[15.5px] text-ink-soft leading-relaxed">
            A base da Estrutura Horizonte (fictícia). Cada versão fica guardada
            com o período em que valeu, e a Lina só cita a que valia na data da
            pergunta.
          </p>
        </div>
        <AdminOnly
          fallback={
            <LockedAction className="h-10 rounded-[8px] px-4 font-medium text-[13.5px]">
              Enviar nova versão
            </LockedAction>
          }
        >
          <UploadButton />
        </AdminOnly>
      </div>

      <div className="mt-10">
        {docs ? (
          <DocumentsTable
            families={families}
            totalVersions={docs.length}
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
