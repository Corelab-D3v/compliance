import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/ui/icon";
import { outlineButton } from "@/components/ui/page-header";
import { Pill } from "@/components/ui/pill";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { docKind, todayInSaoPaulo } from "@/lib/documents";
import { dateBR, timeBR } from "@/lib/format";
import { vigenciaOf } from "@/lib/vigencia";
import { getDocument, listDocuments } from "../services/documents.service";
import { DocumentReader } from "./document-reader";
import { DocumentStatus } from "./document-status";
import { FileIcon } from "./file-icon";

const SITUACAO = {
  vigente: { tone: "green", label: "Vigente" },
  futuro: { tone: "blue", label: "Futura" },
  encerrado: { tone: "gray", label: "Revogada" },
  desativado: { tone: "orange", label: "Desativada" },
} as const;

/** Um documento aberto, com o registro e as outras versões ao lado. */
export async function DocumentDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const [doc, all] = await Promise.all([
    getDocument(id).catch(nullIfNotFound),
    listDocuments(),
  ]);
  if (!doc) notFound();
  const today = todayInSaoPaulo();
  const kind = docKind(doc.filename);
  const st = SITUACAO[vigenciaOf(doc, today)];
  const siblings = all
    .filter((d) => d.title === doc.title)
    .toSorted((a, b) => b.validFrom.localeCompare(a.validFrom));

  return (
    <div className="mx-auto w-full max-w-[1180px] px-4 pt-8 pb-14 sm:px-10 lg:pt-10">
      <Link
        href="/documentos"
        className="inline-flex items-center gap-1.5 text-[13.5px] text-ink-soft hover:text-ink"
      >
        <Icon name="arrowRight" size={15} className="rotate-180" /> Documentos
      </Link>
      <div className="mt-5 grid gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <div className="card animate-rise px-6 py-7 sm:px-10">
          <DocumentReader doc={doc} />
        </div>
        <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <div className="card p-5">
            <div className="flex items-center gap-3">
              <FileIcon filename={doc.filename} format={doc.format} size={34} />
              <div className="min-w-0">
                <p className="truncate font-semibold text-[15px]">
                  {kind.label} v{doc.version}
                </p>
                <Pill tone={st.tone} className="mt-1">
                  {st.label}
                </Pill>
              </div>
            </div>
            <dl className="mt-4 divide-y divide-border text-[13px]">
              {[
                ["Arquivo", doc.filename],
                ["Tamanho", `${(doc.sizeBytes / 1024).toFixed(1)} KB`],
                [
                  "Publicado",
                  `${dateBR(doc.createdAt)} ${timeBR(doc.createdAt)}`,
                ],
                ["Origem", doc.uploadedIp ?? "carga inicial"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 py-2">
                  <dt className="text-ink-soft">{k}</dt>
                  <dd className="truncate text-right">{v}</dd>
                </div>
              ))}
            </dl>
            <a
              href={`/documentos/${doc.id}/original`}
              className={cn(outlineButton, "mt-3 w-full justify-center")}
            >
              <Icon name="download" size={16} /> Baixar original
            </a>
            <DocumentStatus
              key={String(doc.active)}
              id={doc.id}
              active={doc.active}
            />
          </div>
          <nav aria-label="Outras versões" className="card p-5">
            <p className="font-semibold text-[14px]">Versões</p>
            <ol className="mt-2 space-y-1">
              {siblings.map((s) => {
                const sst = SITUACAO[vigenciaOf(s, today)];
                return (
                  <li key={s.id}>
                    <Link
                      href={`/documentos/${s.id}`}
                      aria-current={s.id === doc.id ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-[13.5px]",
                        s.id === doc.id
                          ? "bg-surface-2 font-medium"
                          : "hover:bg-surface-2",
                      )}
                    >
                      v{s.version}
                      <Pill tone={sst.tone} className="h-6 text-[11.5px]">
                        {sst.label}
                      </Pill>
                    </Link>
                  </li>
                );
              })}
            </ol>
          </nav>
          <Link
            href={`/chat?q=${encodeURIComponent(`O que diz o ${kind.label.toLowerCase()}?`)}&data=${doc.validFrom}`}
            className="flex h-12 items-center justify-center gap-2 rounded-full bg-orange text-[15px] text-on-accent transition-transform active:scale-[0.97]"
          >
            Perguntar para a Lina <Icon name="arrowRight" size={17} />
          </Link>
        </aside>
      </div>
    </div>
  );
}
