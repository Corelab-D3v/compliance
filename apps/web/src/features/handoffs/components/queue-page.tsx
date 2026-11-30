import Image from "next/image";
import Link from "next/link";
import { Icon, type IconName } from "@/components/ui/icon";
import { PageHeader } from "@/components/ui/page-header";
import { Pill, type PillTone } from "@/components/ui/pill";
import {
  getDocument,
  listDocuments,
} from "@/features/documents/services/documents.service";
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
  icon: IconName;
  tone: string;
  pill: PillTone;
}[] = [
  {
    status: "pending",
    label: "Pendentes",
    icon: "clock",
    tone: "bg-pill-orange text-pill-orange-ink",
    pill: "orange",
  },
  {
    status: "in_progress",
    label: "Em andamento",
    icon: "users",
    tone: "bg-pill-blue text-pill-blue-ink",
    pill: "blue",
  },
  {
    status: "resolved",
    label: "Resolvidos",
    icon: "checkCircle",
    tone: "bg-pill-green text-pill-green-ink",
    pill: "green",
  },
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
  return (
    <div key={handoff.id} className="animate-fade space-y-5">
      <div className="card p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[12.5px] text-ink-soft">
              Protocolo {protocolOf(handoff.id)}
            </p>
            <h2 className="serif mt-1 text-[22px] leading-tight">{question}</h2>
            {it.rewrittenQuestion ? (
              <p className="mt-1.5 text-[13px] text-ink-soft">
                A Lina entendeu como: {it.rewrittenQuestion}
              </p>
            ) : null}
          </div>
          <Pill tone="orange">
            aguardando {ago(handoff.createdAt, now).replace("há ", "")}
          </Pill>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-3 text-[13px] sm:grid-cols-4">
          {[
            [
              "Recebido",
              `${dateBR(handoff.createdAt)} ${timeBR(handoff.createdAt)}`,
            ],
            ["Regras de", dmy(it.referenceDate)],
            ["Motivo", REASON_LABEL[it.reason] ?? it.reason],
            ["Prompt", it.promptVersion],
          ].map(([k, v]) => (
            <div key={k} className="rounded-[12px] bg-surface-2 px-3 py-2.5">
              <dt className="text-[11.5px] text-ink-soft">{k}</dt>
              <dd className="mt-0.5">{v}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-4 flex items-start gap-3">
          <Image
            src="/lina/rosto.webp"
            alt=""
            width={40}
            height={40}
            className="size-10 shrink-0 rounded-full bg-peach object-cover object-top"
          />
          <div className="rounded-[16px] rounded-tl-[6px] bg-surface-2 px-4 py-3 text-[14px] leading-relaxed">
            <p className="mb-1 text-[12px] text-ink-soft">
              O que a Lina respondeu
            </p>
            {it.answer}
          </div>
        </div>
        {it.conversationId ? (
          <Link
            href={`/chat?c=${it.conversationId}`}
            className="mt-4 inline-flex items-center gap-1.5 text-[13.5px] text-teal hover:underline"
          >
            <Icon name="history" size={15} /> Ver a conversa inteira
          </Link>
        ) : null}
      </div>

      <ResolvePanel
        key={handoff.id}
        id={handoff.id}
        status={handoff.status}
        resolution={handoff.resolution}
        question={question}
        faqNextItem={faq.next}
        faqVersion={faq.version}
      />

      <div className="card p-5">
        <p className="font-semibold text-[14px]">
          Anexos · {attachments.length}
        </p>
        {attachments.length > 0 ? (
          <ul className="mt-3 space-y-1.5">
            {attachments.map((a) => (
              <li
                key={a.id}
                className="flex items-center justify-between gap-3 rounded-[10px] bg-surface-2 px-3 py-2 text-[13px]"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <Icon
                    name="clip"
                    size={15}
                    className="shrink-0 text-ink-soft"
                  />
                  <span className="truncate">{a.filename}</span>
                </span>
                <span className="text-[12px] text-ink-soft">
                  {(a.sizeBytes / 1024).toFixed(0)} KB
                </span>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-3">
          <AttachmentUpload id={handoff.id} />
        </div>
      </div>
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
  const [list, stats] = await Promise.all([
    listHandoffs(status).catch(() => null),
    getStats().catch(() => null),
  ]);
  const items = list?.data ?? [];
  const selectedId = typeof sp.id === "string" ? sp.id : items[0]?.id;
  const [selected, attachments, faq] = await Promise.all([
    selectedId ? getHandoff(selectedId).catch(() => null) : null,
    selectedId
      ? listAttachments(selectedId)
          .then((r) => r.data)
          .catch(() => [])
      : [],
    faqInfo(),
  ]);
  const now = Date.now();
  const counts = stats?.handoffs;

  return (
    <div className="mx-auto w-full max-w-[1280px] px-4 pt-8 pb-14 sm:px-10 lg:pt-10">
      <PageHeader title="Encaminhamentos">
        Tudo que a Lina não teve certeza para responder. Cada resposta sua fica
        no protocolo e pode virar um item do FAQ.
      </PageHeader>

      <nav aria-label="Situação" className="mt-7 grid gap-4 sm:grid-cols-3">
        {TABS.map((t) => (
          <Link
            key={t.status}
            href={`/equipe/fila?status=${t.status}`}
            aria-current={t.status === status ? "page" : undefined}
            className={cn(
              "card flex items-center gap-4 px-5 py-4 transition-[border-color,transform] duration-150 active:scale-[0.99]",
              t.status === status && "border-teal",
            )}
          >
            <span
              className={cn(
                "grid size-12 shrink-0 place-items-center rounded-full",
                t.tone,
              )}
            >
              <Icon name={t.icon} size={24} />
            </span>
            <span>
              <span className="block font-semibold text-[24px] leading-none tabular-nums">
                {counts?.[t.status] ?? "—"}
              </span>
              <span className="mt-1 block text-[13px] text-ink-soft">
                {t.label}
              </span>
            </span>
          </Link>
        ))}
      </nav>

      <div className="mt-6 grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section aria-label="Lista" className="card self-start p-3">
          {items.length === 0 ? (
            <div className="flex flex-col items-center px-4 py-8 text-center">
              <Image
                src="/lina/comemorando.webp"
                alt=""
                width={100}
                height={150}
                className="h-[150px] w-auto"
              />
              <p className="mt-3 font-semibold">Nada por aqui</p>
              <p className="text-[13.5px] text-ink-soft">
                {status === "resolved"
                  ? "Nenhum encaminhamento resolvido ainda."
                  : "A fila está em dia."}
              </p>
            </div>
          ) : (
            <ol className="space-y-1">
              {items.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/equipe/fila?status=${status}&id=${h.id}`}
                    scroll={false}
                    aria-current={h.id === selectedId ? "true" : undefined}
                    className={cn(
                      "block rounded-[12px] px-3.5 py-3 transition-colors",
                      h.id === selectedId
                        ? "bg-surface-2"
                        : "hover:bg-surface-2/60",
                    )}
                  >
                    <span className="flex items-center justify-between gap-2 text-[12px] text-ink-soft">
                      {protocolOf(h.id)}
                      <span>{ago(h.createdAt, now)}</span>
                    </span>
                    <span className="mt-1 line-clamp-2 block text-[14px] leading-snug">
                      {cleanQuestion(h.interaction.question)}
                    </span>
                    <span className="mt-1 block text-[12px] text-ink-soft">
                      {REASON_LABEL[h.interaction.reason] ??
                        h.interaction.reason}
                    </span>
                  </Link>
                </li>
              ))}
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
            <div className="card grid h-64 place-items-center text-ink-soft">
              Escolha um encaminhamento na lista.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
