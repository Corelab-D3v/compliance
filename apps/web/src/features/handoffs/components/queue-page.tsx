import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, type PillTone } from "@/components/ui/pill";
import {
  getDocument,
  listDocuments,
} from "@/features/documents/services/documents.service";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { docKind, parseDoc, protocolOf } from "@/lib/documents";
import { ago, dateBR, timeBR } from "@/lib/format";
import { dmy } from "@/lib/vigencia";
import {
  getHandoff,
  getStats,
  listAttachments,
  listHandoffs,
} from "../services/handoffs.service";
import {
  type Attachment,
  type Handoff,
  type HandoffStatus,
  REASON_LABEL,
} from "../types";
import { AttachmentUpload } from "./attachment-upload";
import { ResolvePanel } from "./resolve-panel";

const TABS: {
  status: HandoffStatus;
  label: string;
  one: string;
  pill: PillTone;
}[] = [
  { status: "pending", label: "Pendentes", one: "pendente", pill: "orange" },
  {
    status: "in_progress",
    label: "Em andamento",
    one: "em andamento",
    pill: "blue",
  },
  { status: "resolved", label: "Resolvidos", one: "resolvido", pill: "green" },
];

const cleanQuestion = (q: string) => q.replace(/\s*\(\d{6,}\)\s*$/, "");

async function faqInfo() {
  try {
    const docs = await listDocuments({ active: true });
    const faq = docs.find((d) => docKind(d.filename).clay === "faq");
    if (!faq) return { next: "4.1", version: "1.0" };
    const parsed = parseDoc((await getDocument(faq.id)).text);
    const last = parsed.items.at(-1)?.item ?? "4.0";
    const [a, b = "0"] = last.split(".");
    return { next: `${a}.${Number(b) + 1}`, version: faq.version };
  } catch {
    return { next: "4.4", version: "1.0" };
  }
}

const fileSize = (b: number) =>
  b >= 1024 * 1024
    ? `${(b / 1024 / 1024).toFixed(1).replace(".", ",")} MB`
    : `${Math.max(1, Math.round(b / 1024))} KB`;

function FileList({
  title,
  hint,
  empty,
  files,
  children,
}: {
  title: string;
  hint?: string;
  empty?: string;
  files: Attachment[];
  children?: ReactNode;
}) {
  return (
    <div className="card p-5">
      <p className="font-medium text-[14px] text-ink">
        {title}{" "}
        <span className="text-ink-faint tabular-nums">{files.length}</span>
      </p>
      {hint ? (
        <p className="mt-0.5 text-[12.5px] text-ink-soft">{hint}</p>
      ) : null}
      {files.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {files.map((a) => {
            const pdf = a.mime === "application/pdf";
            return (
              <li key={a.id}>
                <a
                  href={`/api/anexo/${a.id}`}
                  target="_blank"
                  rel="noopener"
                  className="group flex items-center gap-3 rounded-[12px] border border-border bg-surface px-3 py-2.5 text-[13px] transition-colors hover:bg-surface-2"
                >
                  <span
                    className={cn(
                      "grid size-8 shrink-0 place-items-center rounded-[8px] font-semibold text-[9.5px] tracking-wide",
                      pdf
                        ? "bg-pill-orange text-pill-orange-ink"
                        : "bg-pill-blue text-pill-blue-ink",
                    )}
                    aria-hidden="true"
                  >
                    {pdf ? "PDF" : "IMG"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-ink">
                      {a.filename}
                    </span>
                    <span className="block text-[11.5px] text-ink-faint">
                      {fileSize(a.sizeBytes)} · {dateBR(a.createdAt)}{" "}
                      {timeBR(a.createdAt)}
                    </span>
                  </span>
                  <span className="flex items-center gap-1 text-[12.5px] text-teal group-hover:underline">
                    Abrir <Icon name="external" size={13} />
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : empty ? (
        <p className="mt-3 rounded-[12px] bg-surface-2 px-3 py-2.5 text-[13px] text-ink-soft">
          {empty}
        </p>
      ) : null}
      {children ? <div className="mt-3">{children}</div> : null}
    </div>
  );
}

function Detail({
  handoff,
  attachments,
  faq,
  now,
}: {
  handoff: Handoff;
  attachments: Attachment[];
  faq: { next: string; version: string };
  now: number;
}) {
  const it = handoff.interaction;
  const question = cleanQuestion(it.question);
  const tab = TABS.find((t) => t.status === handoff.status) ?? TABS[0];
  return (
    <div
      key={handoff.id}
      className="grid animate-fade items-start gap-5 xl:grid-cols-[minmax(0,1fr)_300px]"
    >
      <div className="min-w-0 space-y-5">
        <article className="card overflow-hidden">
          <header className="border-border border-b p-5 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[12.5px] text-ink-faint">
              <span className="font-medium text-ink-soft tabular-nums">
                {protocolOf(handoff.id)}
              </span>
              <span aria-hidden="true">·</span>
              <span>
                recebido em {dateBR(handoff.createdAt)} às{" "}
                {timeBR(handoff.createdAt)}
              </span>
              <Pill tone={tab.pill} className="ml-auto h-6 px-2.5 text-[12px]">
                <span className="size-1.5 rounded-full bg-current" />
                {handoff.status === "pending"
                  ? `aguardando ${ago(handoff.createdAt, now).replace("há ", "")}`
                  : tab.one}
              </Pill>
            </div>
            <h2 className="serif mt-2 text-[24px] text-ink leading-tight">
              {question}
            </h2>
            {it.rewrittenQuestion ? (
              <p className="mt-1.5 text-[13px] text-ink-soft">
                A Lina entendeu como: {it.rewrittenQuestion}
              </p>
            ) : null}
          </header>

          <div className="space-y-4 bg-surface-2/50 p-5 sm:px-6">
            <div className="flex justify-end">
              <div className="max-w-[80%] rounded-[16px] rounded-tr-[6px] bg-teal-strong px-4 py-2.5 text-[14px] text-on-accent leading-relaxed">
                <p className="mb-0.5 text-[11.5px] text-on-accent/70">
                  Cliente
                </p>
                {question}
              </div>
            </div>
            <div className="flex items-start gap-3">
              <Image
                src="/lina/rosto.webp"
                alt=""
                width={36}
                height={36}
                className="size-9 shrink-0 rounded-full bg-peach object-cover object-top"
              />
              <div className="max-w-[85%] rounded-[16px] rounded-tl-[6px] border border-border bg-surface px-4 py-3 text-[14px] leading-relaxed">
                <p className="mb-1 text-[11.5px] text-ink-faint">
                  Lina · encaminhou para a equipe
                </p>
                {it.answer}
              </div>
            </div>
            {it.conversationId ? (
              <Link
                href={`/chat?c=${it.conversationId}`}
                className="inline-flex items-center gap-1.5 pl-12 text-[13px] text-teal hover:underline"
              >
                <Icon name="history" size={15} /> Ver a conversa inteira
              </Link>
            ) : null}
          </div>
        </article>

        <ResolvePanel
          key={handoff.id}
          id={handoff.id}
          status={handoff.status}
          resolution={handoff.resolution}
          question={question}
          faqNextItem={faq.next}
          faqVersion={faq.version}
        />
      </div>

      <aside className="grid gap-5 md:grid-cols-2 xl:sticky xl:top-[76px] xl:grid-cols-1">
        <div className="card p-5 md:col-span-2 xl:col-span-1">
          <p className="font-medium text-[14px] text-ink">Detalhes</p>
          <dl className="mt-2 text-[13px]">
            {[
              ["Protocolo", protocolOf(handoff.id)],
              [
                "Recebido",
                `${dateBR(handoff.createdAt)} ${timeBR(handoff.createdAt)}`,
              ],
              ["Motivo", REASON_LABEL[it.reason] ?? it.reason],
              ["Regras de", dmy(it.referenceDate)],
              ["Prompt", it.promptVersion],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex justify-between gap-4 border-border border-b py-2 last:border-b-0"
              >
                <dt className="shrink-0 text-ink-faint">{k}</dt>
                <dd className="text-right text-ink">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <FileList
          title="Arquivos do cliente"
          hint="Enviados no chat. A Lina não lê estes arquivos: a conferência é sua."
          empty="O cliente não anexou arquivos nesta conversa."
          files={attachments.filter((a) => a.conversationId)}
        />
        <FileList
          title="Anexos da equipe"
          hint="Prints e documentos que apoiam a resposta."
          files={attachments.filter((a) => !a.conversationId)}
        >
          <AttachmentUpload id={handoff.id} />
        </FileList>
      </aside>
    </div>
  );
}

/** Encaminhamentos: tudo que a Lina não teve certeza para responder vai para a equipe. */
export async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const status = TABS.find((t) => t.status === sp.status)?.status ?? "pending";
  const [list, stats] = await Promise.all([listHandoffs(status), getStats()]);
  const items = list.data;
  const selectedId = typeof sp.id === "string" ? sp.id : items[0]?.id;
  const [selected, attachments, faq] = await Promise.all([
    selectedId ? getHandoff(selectedId).catch(nullIfNotFound) : null,
    selectedId
      ? listAttachments(selectedId)
          .then((r) => r.data)
          .catch((e) => nullIfNotFound(e) ?? [])
      : [],
    faqInfo(),
  ]);
  const now = Date.now();
  const counts = stats?.handoffs;
  const oldest =
    status === "pending"
      ? items.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
      : undefined;

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-7 lg:pt-7">
      <PageHeader
        title="Encaminhamentos"
        eyebrow={
          counts
            ? `${counts.pending} pendentes · ${counts.in_progress} em andamento · ${counts.resolved} resolvidos${oldest ? ` · o mais antigo espera ${ago(oldest.createdAt, now).replace("há ", "")}` : ""}`
            : undefined
        }
      >
        Tudo que a Lina não teve certeza para responder. Cada resposta sua fica
        no protocolo e pode virar um item do FAQ.
      </PageHeader>

      <div className="mt-6 grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <section
          aria-label="Lista de encaminhamentos"
          className="card flex max-h-[460px] flex-col self-start overflow-hidden lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh/var(--zoom,1)-92px)]"
        >
          <nav
            aria-label="Situação"
            className="flex gap-1 border-border border-b p-2"
          >
            {TABS.map((t) => {
              const on = t.status === status;
              return (
                <Link
                  key={t.status}
                  href={`/equipe/fila?status=${t.status}`}
                  aria-current={on ? "page" : undefined}
                  className={cn(
                    "flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-[10px] px-2 text-[13px] transition-colors duration-150",
                    on
                      ? "bg-teal-strong text-on-accent"
                      : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {t.label}
                  <span
                    className={cn(
                      "text-[12px] tabular-nums",
                      on ? "text-on-accent/70" : "text-ink-faint",
                    )}
                  >
                    {counts?.[t.status] ?? "—"}
                  </span>
                </Link>
              );
            })}
          </nav>
          {items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="grid size-11 place-items-center rounded-[12px] bg-surface-2 text-ink-soft">
                <Icon
                  name={status === "resolved" ? "checkCircle" : "inbox"}
                  size={20}
                />
              </span>
              <p className="mt-3 font-medium text-[14px] text-ink">
                {status === "resolved" ? "Nada resolvido ainda" : "Fila em dia"}
              </p>
              <p className="mt-1 text-[13px] text-ink-soft">
                {status === "resolved"
                  ? "As respostas da equipe aparecem aqui."
                  : "Quando a Lina não tiver certeza, a pergunta chega aqui."}
              </p>
            </div>
          ) : (
            <ol className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {items.map((h) => {
                const on = h.id === selectedId;
                const late =
                  status === "pending" &&
                  now - new Date(h.createdAt).getTime() > 24 * 3600 * 1000;
                return (
                  <li key={h.id} className="relative">
                    {on ? (
                      <span className="absolute inset-y-2 left-0 w-[3px] rounded-r-full bg-teal" />
                    ) : null}
                    <Link
                      href={`/equipe/fila?status=${status}&id=${h.id}`}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      className={cn(
                        "block px-4 py-3 transition-colors",
                        on ? "bg-teal-soft/50" : "hover:bg-surface-2/70",
                      )}
                    >
                      <span className="flex items-center justify-between gap-2 text-[12px]">
                        <span className="text-ink-faint tabular-nums">
                          {protocolOf(h.id)}
                        </span>
                        <span
                          className={cn(
                            "tabular-nums",
                            late ? "text-orange-strong" : "text-ink-faint",
                          )}
                        >
                          {ago(h.createdAt, now)}
                        </span>
                      </span>
                      <span className="mt-0.5 line-clamp-2 block text-[14px] text-ink leading-snug">
                        {cleanQuestion(h.interaction.question)}
                      </span>
                      <span className="mt-1 block truncate text-[12px] text-ink-soft">
                        {REASON_LABEL[h.interaction.reason] ??
                          h.interaction.reason}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section aria-label="Detalhe" className="min-w-0">
          {selected ? (
            <Detail
              handoff={selected}
              attachments={attachments}
              faq={faq}
              now={now}
            />
          ) : (
            <div className="card grid h-64 place-items-center text-[14px] text-ink-soft">
              Escolha um encaminhamento na lista.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
