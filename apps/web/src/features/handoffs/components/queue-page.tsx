import Link from "next/link";
import { connection } from "next/server";
import type { ReactNode } from "react";
import { DecisionChip } from "@/components/ui/decision-chip";
import { Icon } from "@/components/ui/icon";
import { LinaMark } from "@/components/ui/lina";
import { LockedAction } from "@/components/ui/locked-action";
import { PeriodFilter } from "@/components/ui/period-filter";
import { VigenciaRuler } from "@/components/ui/vigencia-ruler";
import {
  getDocument,
  listDocuments,
} from "@/features/documents/services/documents.service";
import type { OfficialDocument } from "@/features/documents/types";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { type DayRange, parseRange, rangeParams } from "@/lib/day-range";
import {
  docKind,
  parseDoc,
  protocolOf,
  todayInSaoPaulo,
} from "@/lib/documents";
import { ago, dateBR, timeBR } from "@/lib/format";
import { sessionUser } from "@/lib/session";
import { byTitle, dmy, vigenciaOf } from "@/lib/vigencia";
import { KIND, missingFromCheck } from "../lib/decision";
import { suggestedCheck } from "../lib/suggested-check";
import {
  countHandoffs,
  getHandoff,
  listAttachments,
  listHandoffs,
} from "../services/handoffs.service";
import {
  type Attachment,
  type Handoff,
  type HandoffKind,
  type HandoffStatus,
  handoffKindSchema,
  REASON_LABEL,
} from "../types";
import { AttachmentUpload } from "./attachment-upload";
import { ReadingSummary, SuggestedCheck } from "./file-reading";
import { DecisionBadge, KindBadge } from "./handoff-badges";
import { ResolvePanel } from "./resolve-panel";

const SLA_HOURS = 24;

const TABS: { status: HandoffStatus; label: string; one: string }[] = [
  { status: "pending", label: "Pendentes", one: "pendente" },
  { status: "in_progress", label: "Em andamento", one: "em andamento" },
  { status: "resolved", label: "Resolvidos", one: "resolvido" },
];

const cleanQuestion = (q: string) => q.replace(/\s*\(\d{6,}\)\s*$/, "");
const waited = (iso: string, now: number) => ago(iso, now).replace("há ", "");

async function faqInfo(docs: OfficialDocument[]) {
  try {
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

function Wait({
  at,
  now,
  status,
}: {
  at: string;
  now: number;
  status: HandoffStatus;
}) {
  const hours = (now - Date.parse(at)) / 3_600_000;
  const late = status === "pending" && hours > SLA_HOURS;
  if (status === "resolved")
    return (
      <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">
        {dateBR(at)}
      </span>
    );
  return (
    <span
      className={cn(
        "flex shrink-0 items-center gap-1.5 text-[12px] tabular-nums",
        late ? "text-danger" : "text-ink-faint",
      )}
    >
      <span
        className={cn(
          "size-1.5 rounded-full",
          late ? "bg-danger" : "bg-orange",
        )}
      />
      {waited(at, now)}
    </span>
  );
}

function Panel({
  title,
  hint,
  children,
  className,
}: {
  title: ReactNode;
  hint?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        "rounded-[14px] border border-border bg-surface p-5",
        className,
      )}
    >
      <h3 className="text-[13px] text-ink-soft">{title}</h3>
      {hint ? (
        <p className="mt-0.5 text-[12px] text-ink-faint">{hint}</p>
      ) : null}
      <div className="mt-3">{children}</div>
    </section>
  );
}

function FileList({
  files,
  empty,
  reading,
}: {
  files: Attachment[];
  empty?: string;
  /** Mostra abaixo de cada arquivo o que a Lina leu dele (arquivos do cliente). */
  reading?: boolean;
}) {
  if (files.length === 0)
    return empty ? (
      <p className="rounded-[8px] border border-border border-dashed px-3 py-2.5 text-[13px] text-ink-soft">
        {empty}
      </p>
    ) : null;
  return (
    <ul className={reading ? "space-y-3" : "space-y-1.5"}>
      {files.map((a) => {
        const pdf = a.mime === "application/pdf";
        return (
          <li key={a.id}>
            <a
              href={`/api/anexo/${a.id}`}
              target="_blank"
              rel="noopener"
              className="group flex items-center gap-3 rounded-[8px] border border-border bg-surface px-3 py-2.5 text-[13px] transition-colors hover:bg-surface-2"
            >
              <span
                className={cn(
                  "grid size-8 shrink-0 place-items-center rounded-[8px] font-semibold text-[9.5px]",
                  pdf
                    ? "bg-amber-soft text-amber-ink"
                    : "bg-teal-soft text-teal",
                )}
                aria-hidden="true"
              >
                {pdf ? "PDF" : "IMG"}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-ink">{a.filename}</span>
                <span className="block text-[11.5px] text-ink-faint tabular-nums">
                  {fileSize(a.sizeBytes)} · {dateBR(a.createdAt)}{" "}
                  {timeBR(a.createdAt)}
                </span>
              </span>
              <Icon
                name="external"
                size={14}
                className="text-ink-faint group-hover:text-teal"
              />
            </a>
            {reading && a.extraction ? (
              <div className="px-3 pt-2 pb-1">
                <ReadingSummary extraction={a.extraction} />
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function Detail({
  handoff,
  attachments,
  faq,
  docs,
  now,
  canEdit,
}: {
  canEdit: boolean;
  handoff: Handoff;
  attachments: Attachment[];
  faq: { next: string; version: string };
  docs: OfficialDocument[];
  now: number;
}) {
  const it = handoff.interaction;
  const clientFiles = attachments.filter((a) => a.conversationId);
  const question = cleanQuestion(it.question);
  const date = it.referenceDate.slice(0, 10);
  const groups = byTitle(docs).toSorted((a, b) => b.length - a.length);
  const main = groups.find((g) => /regulamento/i.test(g[0].title)) ?? groups[0];
  const inForce = docs.filter((d) => vigenciaOf(d, date) === "vigente");
  const hours = (now - Date.parse(handoff.createdAt)) / 3_600_000;
  const late = handoff.status === "pending" && hours > SLA_HOURS;

  return (
    <div
      key={handoff.id}
      className="grid animate-fade items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_320px]"
    >
      <div className="min-w-0 space-y-5">
        <article className="overflow-hidden rounded-[14px] border border-border bg-surface">
          <header className="px-5 pt-5 pb-5 sm:px-6">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-faint">
              <KindBadge kind={handoff.kind} size="sm" />
              <span className="text-ink-soft tabular-nums">
                {protocolOf(handoff.id)}
              </span>
              <span aria-hidden="true">·</span>
              <span>{REASON_LABEL[it.reason] ?? it.reason}</span>
              <span
                className={cn(
                  "ml-auto inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[12px]",
                  handoff.status === "resolved"
                    ? "bg-teal-soft text-teal"
                    : late
                      ? "bg-danger/10 text-danger"
                      : "bg-surface-3 text-ink-soft",
                )}
              >
                <span className="size-1.5 rounded-full bg-current" />
                {handoff.status === "pending"
                  ? `espera ${waited(handoff.createdAt, now)}${late ? " · passou de 24 h" : ""}`
                  : (TABS.find((t) => t.status === handoff.status)?.one ?? "")}
              </span>
            </div>
            <h2 className="display mt-4 text-[clamp(22px,2vw,28px)] text-ink leading-[1.12]">
              {question}
            </h2>
            {it.rewrittenQuestion ? (
              <p className="mt-2 text-[13px] text-ink-soft">
                A Lina entendeu como: {it.rewrittenQuestion}
              </p>
            ) : null}
          </header>

          <div className="border-border border-t bg-surface-2/60 px-5 py-5 sm:px-6">
            <p className="text-[13px] text-ink-soft">O que a Lina juntou</p>
            <div className="mt-3 grid gap-5 md:grid-cols-2">
              <div>
                <p className="text-[13px] text-ink-soft">
                  Regras de{" "}
                  <span className="text-ink tabular-nums">{dmy(date)}</span>
                </p>
                {main ? (
                  <VigenciaRuler
                    versions={main.map((d) => ({
                      id: d.id,
                      version: d.version,
                      validFrom: d.validFrom,
                      validTo: d.validTo,
                    }))}
                    date={date}
                    today={date}
                    size="sm"
                    className="mt-2"
                  />
                ) : null}
                <p className="mt-3 text-[13px] text-ink-soft">
                  Em vigor nessa data:
                </p>
                <ul className="mt-1.5 flex flex-wrap gap-1.5">
                  {inForce.map((d) => (
                    <li key={d.id}>
                      <Link
                        href={`/documentos/${d.id}`}
                        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-[12px] text-ink transition-colors hover:border-border-strong"
                      >
                        {docKind(d.filename).label}
                        <span className="text-[11.5px] text-ink-faint">
                          v{d.version}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="flex gap-3">
                <span className="shrink-0">
                  <LinaMark size={30} />
                </span>
                <div className="min-w-0">
                  <DecisionChip action={it.action} />
                  <p className="mt-2 text-[14px] text-ink leading-relaxed">
                    {it.answer}
                  </p>
                  {it.sources.length ? (
                    <p className="mt-2 text-[12px] text-ink-faint">
                      consultou{" "}
                      {it.sources
                        .map(
                          (s) =>
                            `${docKind(s.document).label} v${s.version} · ${s.item}`,
                        )
                        .join(", ")}
                    </p>
                  ) : null}
                  {it.conversationId ? (
                    <Link
                      href={`/chat?c=${it.conversationId}`}
                      className="mt-3 inline-flex items-center gap-1.5 text-[13px] text-teal hover:underline"
                    >
                      <Icon name="history" size={15} /> Ver a conversa inteira
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </article>

        <ResolvePanel
          key={handoff.id}
          id={handoff.id}
          status={handoff.status}
          kind={handoff.kind}
          resolution={handoff.resolution}
          decision={handoff.decision ?? null}
          missing={missingFromCheck(suggestedCheck(clientFiles).rows)}
          question={question}
          faqNextItem={faq.next}
          faqVersion={faq.version}
          canEdit={canEdit}
        />
      </div>

      <aside className="grid gap-5 md:grid-cols-2 2xl:sticky 2xl:top-[76px] 2xl:grid-cols-1">
        <Panel title="Detalhes" className="md:col-span-2 2xl:col-span-1">
          <dl className="-my-1.5 text-[13px]">
            {[
              ["Protocolo", protocolOf(handoff.id)],
              [
                "Recebido",
                `${dateBR(handoff.createdAt)} ${timeBR(handoff.createdAt)}`,
              ],
              ["Regras de", dmy(date)],
              ["Prompt", it.promptVersion],
              [
                "Tempo da Lina",
                `${(it.latencyMs / 1000).toFixed(1).replace(".", ",")} s`,
              ],
            ].map(([k, v]) => (
              <div
                key={k}
                className="flex justify-between gap-4 border-border border-b py-2 last:border-b-0"
              >
                <dt className="shrink-0 text-ink-faint">{k}</dt>
                <dd className="text-right text-ink tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel
          title="Arquivos do cliente"
          hint="Enviados no chat. Abaixo de cada um, o que a Lina leu: confira no arquivo."
        >
          <FileList
            files={clientFiles}
            empty="O cliente não anexou arquivos nesta conversa."
            reading
          />
        </Panel>
        {clientFiles.some((a) => a.extraction) ? (
          <Panel
            title="Conferência sugerida"
            hint="Sugestão da Lina contra a política KYC, a partir do que ela leu. Confira o arquivo: quem decide é a equipe."
          >
            <SuggestedCheck files={clientFiles} />
          </Panel>
        ) : null}
        <Panel
          title="Anexos da equipe"
          hint="Prints e documentos que apoiam a resposta."
        >
          <FileList files={attachments.filter((a) => !a.conversationId)} />
          <div className="mt-3">
            {canEdit ? (
              <AttachmentUpload id={handoff.id} />
            ) : (
              <LockedAction
                wrapperClassName="w-full"
                className="w-full justify-start rounded-[12px] px-3 py-2.5 text-left text-[13px]"
              >
                Anexar imagem ou PDF da equipe
              </LockedAction>
            )}
          </div>
        </Panel>
      </aside>
    </div>
  );
}

/** Link da fila mantendo a situação, o motivo (`?motivo=`) e o período (`?de=&ate=`). */
function queueHref(p: {
  status: HandoffStatus;
  kind?: HandoffKind;
  id?: string;
  range?: DayRange;
}) {
  const q = new URLSearchParams({ status: p.status, ...rangeParams(p.range) });
  if (p.kind) q.set("motivo", p.kind);
  if (p.id) q.set("id", p.id);
  return `/equipe/fila?${q}`;
}

export async function QueuePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const status = TABS.find((t) => t.status === sp.status)?.status ?? "pending";
  const kind = handoffKindSchema.safeParse(sp.motivo).data;
  const range = parseRange(sp);
  const user = await sessionUser();
  const [list, counts, docs] = await Promise.all([
    listHandoffs(status, 50, undefined, range, kind),
    // Contagens das abas no mesmo período da lista
    Promise.all(TABS.map((t) => countHandoffs(t.status, range))).then(
      ([pending, in_progress, resolved]) => ({
        pending,
        in_progress,
        resolved,
      }),
    ),
    listDocuments({ active: true }).catch(() => []),
  ]);
  const items = list?.data ?? [];
  const selectedId = typeof sp.id === "string" ? sp.id : items[0]?.id;
  const [selected, attachments, faq] = await Promise.all([
    selectedId ? getHandoff(selectedId).catch(nullIfNotFound) : null,
    selectedId
      ? listAttachments(selectedId)
          .then((r) => r.data)
          .catch((e) => nullIfNotFound(e) ?? [])
      : [],
    faqInfo(docs),
  ]);
  await connection();
  const now = Date.now();
  const today = todayInSaoPaulo();
  const oldest =
    status === "pending"
      ? items.toSorted((a, b) => a.createdAt.localeCompare(b.createdAt))[0]
      : undefined;
  const late = items.filter(
    (h) =>
      status === "pending" &&
      (now - Date.parse(h.createdAt)) / 3_600_000 > SLA_HOURS,
  ).length;

  const DAYS = 14;
  const dayMs = 86_400_000;
  // Com período, o gráfico termina no último dia dele
  const end = range ? Date.parse(`${range.to}T12:00:00Z`) : now;
  const startDay = Math.floor(end / dayMs) - (DAYS - 1);
  const arrivals = Array.from({ length: DAYS }, () => 0);
  for (const h of items) {
    const i = Math.floor(Date.parse(h.createdAt) / dayMs) - startDay;
    if (i >= 0 && i < DAYS) arrivals[i]++;
  }
  const peak = Math.max(1, ...arrivals);
  // Contagem por motivo vem da API (sem o filtro de motivo); API antiga: conta a página
  const byKind =
    list?.byKind ??
    Object.fromEntries(
      handoffKindSchema.options.map((k) => [
        k,
        items.filter((h) => h.kind === k).length,
      ]),
    );
  const reasons = handoffKindSchema.options
    .map((k) => ({ kind: k, n: byKind[k] ?? 0 }))
    .filter((r) => r.n > 0 || r.kind === kind);
  const ready = byKind.dossie_completo ?? 0;
  const tab = TABS.find((t) => t.status === status) ?? TABS[0];

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-8 sm:pt-8">
      <header>
        <p className="text-[13px] text-ink-faint">Fila da equipe</p>
        <h1 className="display mt-1.5 text-[clamp(26px,2.6vw,34px)] text-ink leading-[1.1]">
          {status === "pending" && items.length
            ? `${items.length} ${items.length === 1 ? "pergunta espera" : "perguntas esperam"} você`
            : "Tudo que a Lina não teve certeza"}
        </h1>
        <nav aria-label="Situação" className="mt-4 flex flex-wrap gap-2">
          {TABS.map((t) => {
            const on = t.status === status;
            return (
              <Link
                key={t.status}
                href={queueHref({ status: t.status, kind, range })}
                aria-current={on ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] transition-colors",
                  on
                    ? "bg-teal text-on-accent"
                    : "border border-border bg-surface text-ink-soft hover:border-border-strong hover:text-ink",
                )}
              >
                {t.label}
                <span
                  className={cn(
                    "tabular-nums",
                    on ? "opacity-80" : "text-ink-faint",
                  )}
                >
                  {counts?.[t.status] ?? "—"}
                </span>
              </Link>
            );
          })}
          <Link
            href={queueHref({
              status,
              kind: kind === "dossie_completo" ? undefined : "dossie_completo",
              range,
            })}
            aria-current={kind === "dossie_completo" ? "page" : undefined}
            className={cn(
              "inline-flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] transition-colors",
              kind === "dossie_completo"
                ? "bg-pill-green text-pill-green-ink ring-1 ring-pill-green-ink/40"
                : "border border-border bg-surface text-ink-soft hover:border-border-strong hover:text-ink",
            )}
          >
            <Icon name="checkCircle" size={14} />
            Prontos para aprovação
            <span
              className={cn(
                "tabular-nums",
                kind === "dossie_completo" ? "opacity-80" : "text-ink-faint",
              )}
            >
              {ready}
            </span>
            {kind === "dossie_completo" ? (
              <Icon name="close" size={13} />
            ) : null}
          </Link>
          <PeriodFilter
            path="/equipe/fila"
            params={kind ? { status, motivo: kind } : { status }}
            value={range}
            today={today}
          />
          <Link
            href="/chat"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-border bg-surface px-3.5 text-[13px] text-ink-soft transition-colors hover:border-border-strong hover:text-ink"
          >
            <Icon name="chat" size={14} /> Testar a Lina
          </Link>
        </nav>
      </header>

      <div className="mt-6 grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <section
          aria-label="Resumo"
          className="rounded-[14px] border border-border bg-surface p-5"
        >
          <p className="flex items-center gap-1.5 text-[13px] text-ink-soft">
            {status === "pending"
              ? "Esperando a equipe"
              : `Total ${tab.one === "resolvido" ? "resolvido" : tab.one}`}
          </p>
          <p className="display mt-1 text-[44px] text-ink leading-none tabular-nums">
            {items.length}
          </p>
          <p className="mt-1.5 text-[13px] text-ink-faint">
            {oldest
              ? `A mais antiga espera ${waited(oldest.createdAt, now)}${late ? ` · ${late} ${late === 1 ? "passou" : "passaram"} de 24 h` : ""}`
              : "Cada resposta fica no protocolo e pode virar item do FAQ."}
          </p>
          <div aria-hidden="true" className="mt-5 flex h-20 items-end gap-1.5">
            {arrivals.map((n, i) => (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: um dia por posição
                key={i}
                className={cn(
                  "flex-1 rounded-t-[3px]",
                  n
                    ? i === DAYS - 1
                      ? "bg-teal"
                      : "bg-teal/45"
                    : "bg-surface-3",
                )}
                style={{ height: `${n ? Math.max(8, (n / peak) * 100) : 4}%` }}
                title={`${n} no dia`}
              />
            ))}
          </div>
          <p className="mt-2 flex justify-between text-[12px] text-ink-faint">
            <span>
              {range ? "chegadas em 14 dias" : "chegadas nos últimos 14 dias"}
            </span>
            <span>{range ? dmy(range.to) : "hoje"}</span>
          </p>
        </section>

        <section
          aria-label="Por motivo"
          className="rounded-[14px] border border-border bg-surface p-5"
        >
          <p className="flex items-center justify-between gap-3 text-[13px] text-ink-soft">
            Por que a Lina encaminhou
            {kind ? (
              <Link
                href={queueHref({ status, range })}
                scroll={false}
                className="shrink-0 text-[12.5px] text-teal underline-offset-2 hover:underline"
              >
                Ver todos
              </Link>
            ) : null}
          </p>
          {reasons.length ? (
            <ul className="mt-2 divide-y divide-border">
              {reasons.map((r) => {
                const on = r.kind === kind;
                return (
                  <li key={r.kind}>
                    <Link
                      href={queueHref({
                        status,
                        kind: on ? undefined : r.kind,
                        range,
                      })}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      className={cn(
                        "-mx-2 flex items-center justify-between gap-3 rounded-[8px] px-2 py-2 text-[13.5px] transition-colors",
                        on ? "bg-surface-2" : "hover:bg-surface-2/60",
                      )}
                    >
                      <KindBadge kind={r.kind} size="sm" />
                      <span className="shrink-0 font-medium text-ink tabular-nums">
                        {r.n}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="mt-3 text-[13.5px] text-ink-faint">
              Nada nesta situação.
            </p>
          )}
        </section>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          ["Mais antiga", oldest ? waited(oldest.createdAt, now) : "—", ""],
          ["Passaram de 24 h", late, late ? "text-danger" : ""],
          ["Em andamento", counts?.in_progress ?? 0, ""],
          ["Resolvidas", counts?.resolved ?? 0, "text-success"],
        ].map(([label, n, tone]) => (
          <div
            key={String(label)}
            className="rounded-[14px] border border-border bg-surface px-5 py-4"
          >
            <p className="text-[12.5px] text-ink-soft">{label}</p>
            <p
              className={cn(
                "mt-1 font-semibold text-[22px] text-ink tabular-nums",
                String(tone),
              )}
            >
              {n}
            </p>
          </div>
        ))}
      </div>

      <div className="mt-8 grid gap-5 lg:grid-cols-[360px_minmax(0,1fr)]">
        <section
          aria-label="Lista de encaminhamentos"
          className="flex max-h-[460px] flex-col self-start overflow-hidden rounded-[14px] border border-border bg-surface lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-92px)]"
        >
          {items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-[12px] bg-surface-2 text-ink-soft">
                <Icon
                  name={status === "resolved" ? "checkCircle" : "inbox"}
                  size={22}
                />
              </span>
              <p className="mt-4 font-medium text-[14.5px] text-ink">
                {kind
                  ? `Nada com o motivo “${KIND[kind].label}”`
                  : range
                    ? "Nada neste período"
                    : status === "resolved"
                      ? "Nada resolvido ainda"
                      : "Fila em dia"}
              </p>
              <p className="mt-1 text-[13px] text-ink-soft">
                {kind
                  ? "Tire o filtro de motivo para ver a fila inteira."
                  : range
                    ? "Escolha outras datas ou veja a fila inteira."
                    : status === "resolved"
                      ? "As respostas da equipe aparecem aqui."
                      : "Quando a Lina não tiver certeza, a pergunta chega aqui."}
              </p>
              {range || kind ? (
                <Link
                  href={queueHref({ status })}
                  scroll={false}
                  className="mt-4 inline-flex h-8 items-center rounded-full border border-border px-3.5 text-[13px] text-ink-soft transition-colors hover:border-border-strong hover:text-ink"
                >
                  {kind ? "Limpar filtros" : "Limpar período"}
                </Link>
              ) : null}
            </div>
          ) : (
            <ol className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {items.map((h) => {
                const on = h.id === selectedId;
                return (
                  <li key={h.id} className="relative">
                    <Link
                      href={queueHref({ status, kind, id: h.id, range })}
                      scroll={false}
                      aria-current={on ? "true" : undefined}
                      className={cn(
                        "block px-4 py-3.5 transition-colors",
                        on ? "bg-surface-2" : "hover:bg-surface-2/60",
                      )}
                    >
                      <span className="flex items-start justify-between gap-3">
                        <span
                          className={cn(
                            "line-clamp-2 text-[14px] leading-snug",
                            on ? "font-medium text-ink" : "text-ink",
                          )}
                        >
                          {cleanQuestion(h.interaction.question)}
                        </span>
                        <Wait at={h.createdAt} now={now} status={status} />
                      </span>
                      <span className="mt-2 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1.5">
                        <KindBadge kind={h.kind} size="sm" />
                        {h.decision ? (
                          <DecisionBadge decision={h.decision} size="sm" />
                        ) : null}
                        <span className="min-w-0 truncate text-[12px] text-ink-faint tabular-nums">
                          {protocolOf(h.id)}
                        </span>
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
              docs={docs}
              now={now}
              canEdit={user?.admin === true}
            />
          ) : (
            <div className="grid h-64 place-items-center rounded-[14px] border border-border bg-surface text-[14px] text-ink-soft">
              Escolha um encaminhamento na lista.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
