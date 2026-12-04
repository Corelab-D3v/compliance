import Link from "next/link";
import { connection } from "next/server";
import { z } from "zod";
import { DecisionChip } from "@/components/ui/decision-chip";
import { Icon } from "@/components/ui/icon";
import { LinaMark } from "@/components/ui/lina";
import { Pager, pageParam } from "@/components/ui/pager";
import { PeriodFilter } from "@/components/ui/period-filter";
import { getStats } from "@/features/handoffs/services/handoffs.service";
import { REASON_LABEL } from "@/features/handoffs/types";
import { nullIfNotFound } from "@/lib/api-client";
import { cn } from "@/lib/cn";
import { type DayRange, parseRange, rangeParams } from "@/lib/day-range";
import { docKind, protocolOf, todayInSaoPaulo } from "@/lib/documents";
import { ago, dateBR, timeBR } from "@/lib/format";
import { dmy } from "@/lib/vigencia";
import { getInteraction, listInteractionPage } from "../services/audit.service";
import type { AnswerAction, Interaction } from "../types";

const LIMIT = 20;

const TABS: { action?: AnswerAction; label: string }[] = [
  { label: "Todas" },
  { action: "responder", label: "Respondidas" },
  { action: "abster_e_encaminhar", label: "Encaminhadas" },
  { action: "manter_fontes", label: "Recusadas" },
];

const clean = (q: string) => q.replace(/\s*\(\d{6,}\)\s*$/, "");
// Resposta em cache volta em milissegundos: "0 s" esconderia isso
const seconds = (ms: number) =>
  ms < 1000
    ? `${ms} ms`
    : `${(ms / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} s`;
const modelName = (m: string | null) => m?.split("/").at(-1) ?? "sem modelo";

function reasonOf(it: Interaction) {
  if (it.reason !== "answered") return REASON_LABEL[it.reason] ?? it.reason;
  return it.action === "manter_fontes"
    ? "Manteve as fontes oficiais"
    : "Respondeu citando a base";
}

/** "Taxas 2.1, 2.7 · FAQ 4.1": documento e itens citados, sem repetir o documento. */
function sourcesOf(it: Interaction) {
  const by = Map.groupBy(it.sources, (s) => docKind(s.document).label);
  return [...by]
    .map(([doc, list]) => `${doc} ${list.map((s) => s.item).join(", ")}`)
    .join(" · ");
}

function href(p: {
  action?: AnswerAction;
  page?: number;
  id?: string;
  range?: DayRange;
}) {
  const q = new URLSearchParams(rangeParams(p.range));
  if (p.action) q.set("action", p.action);
  if (p.page && p.page > 1) q.set("page", String(p.page));
  if (p.id) q.set("id", p.id);
  const s = q.toString();
  return `/equipe/respostas${s ? `?${s}` : ""}`;
}

function Detail({ it, now }: { it: Interaction; now: number }) {
  const date = it.referenceDate.slice(0, 10);
  return (
    <div
      key={it.id}
      className="grid animate-fade items-start gap-5 2xl:grid-cols-[minmax(0,1fr)_300px]"
    >
      <article className="min-w-0 overflow-hidden rounded-[14px] border border-border bg-surface">
        <header className="px-5 pt-5 pb-5 sm:px-6">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-2 text-[13px] text-ink-faint">
            <span className="text-ink-soft tabular-nums">
              {dateBR(it.createdAt)} às {timeBR(it.createdAt)}
            </span>
            <span aria-hidden="true">·</span>
            <span>{ago(it.createdAt, now)}</span>
            <DecisionChip action={it.action} className="ml-auto" />
          </div>
          <h2 className="display mt-4 text-[clamp(22px,2vw,28px)] text-ink leading-[1.12]">
            {clean(it.question)}
          </h2>
          {it.rewrittenQuestion ? (
            <p className="mt-2 text-[13px] text-ink-soft">
              A Lina entendeu como: {it.rewrittenQuestion}
            </p>
          ) : null}
        </header>

        <section
          aria-labelledby="resposta"
          className="flex gap-3 border-border border-t bg-surface-2/60 px-5 py-5 sm:px-6"
        >
          <span className="shrink-0">
            <LinaMark size={30} />
          </span>
          <div className="min-w-0">
            <h3 id="resposta" className="text-[13px] text-ink-soft">
              O que a Lina respondeu
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-[15px] text-ink leading-relaxed">
              {it.answer}
            </p>
          </div>
        </section>

        <section
          aria-labelledby="fontes"
          className="border-border border-t px-5 py-5 sm:px-6"
        >
          <div className="flex items-baseline justify-between gap-3">
            <h3 id="fontes" className="font-medium text-[14px] text-ink">
              Fontes citadas
            </h3>
            <span className="text-[12px] text-ink-faint tabular-nums">
              {it.sources.length}
            </span>
          </div>
          {it.sources.length === 0 ? (
            <p className="mt-2 text-[13.5px] text-ink-soft">
              Nenhuma fonte citada.{" "}
              {it.action === "abster_e_encaminhar"
                ? "Sem regra na base, a pergunta foi para a fila da equipe."
                : ""}
            </p>
          ) : (
            <ol className="mt-3 space-y-2.5">
              {it.sources.map((s) => (
                <li
                  key={`${s.document}${s.version}${s.item}`}
                  className="rounded-[12px] border border-border px-4 py-3"
                >
                  <p className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
                    <span className="font-medium text-ink">
                      {docKind(s.document).label}
                    </span>
                    <span className="text-ink-faint tabular-nums">
                      v{s.version}
                    </span>
                    <span className="text-ink-soft">item {s.item}</span>
                    <span className="ml-auto truncate font-mono text-[11.5px] text-ink-faint">
                      {s.document}
                    </span>
                  </p>
                  <blockquote className="mt-1.5 text-[13.5px] text-ink-soft leading-relaxed">
                    “{s.excerpt}”
                  </blockquote>
                </li>
              ))}
            </ol>
          )}
        </section>
      </article>

      <aside className="rounded-[14px] border border-border bg-surface p-5 2xl:sticky 2xl:top-[76px]">
        <h3 className="text-[13px] text-ink-soft">Detalhes</h3>
        <dl className="mt-2 text-[13px]">
          {[
            ["Registro", protocolOf(it.id)],
            ["Regras de", dmy(date)],
            ["Motivo", reasonOf(it)],
            ["Modelo", modelName(it.model)],
            ["Prompt", it.promptVersion],
            ["Tempo", seconds(it.latencyMs)],
          ].map(([k, v]) => (
            <div
              key={k}
              className="flex justify-between gap-4 border-border border-b py-2 last:border-b-0"
            >
              <dt className="shrink-0 text-ink-faint">{k}</dt>
              <dd className="min-w-0 break-words text-right text-ink tabular-nums">
                {v}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex flex-col gap-2 text-[13px]">
          {it.conversationId ? (
            <Link
              href={`/chat?c=${it.conversationId}`}
              className="inline-flex items-center gap-1.5 text-teal hover:underline"
            >
              <Icon name="history" size={15} /> Ver a conversa inteira
            </Link>
          ) : null}
          {it.action === "abster_e_encaminhar" ? (
            <Link
              href="/equipe/fila"
              className="inline-flex items-center gap-1.5 text-teal hover:underline"
            >
              <Icon name="inbox" size={15} /> Abrir a fila da equipe
            </Link>
          ) : null}
        </div>
      </aside>
    </div>
  );
}

/** Auditoria: cada resposta que a Lina deu, com motivo, fontes, modelo e tempo. */
export async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const tab = TABS.find((t) => t.action && t.action === sp.action) ?? TABS[0];
  const page = pageParam(sp.page);
  const askedId = typeof sp.id === "string" ? sp.id : undefined;
  const id = z.uuid().safeParse(askedId).data;
  const range = parseRange(sp);
  const link = (p: Parameters<typeof href>[0]) => href({ ...p, range });

  const [list, stats] = await Promise.all([
    listInteractionPage({ action: tab.action, page, limit: LIMIT, range }),
    getStats(range),
  ]);
  const items = list.data;
  const selectedId = askedId ? id : items[0]?.id;
  const selected = selectedId
    ? await getInteraction(selectedId).catch(nullIfNotFound)
    : null;
  await connection();
  const now = Date.now();
  const today = todayInSaoPaulo();

  const counts: Record<string, number> = {
    Todas: stats.total,
    Respondidas: stats.byAction.responder,
    Encaminhadas: stats.byAction.abster_e_encaminhar,
    Recusadas: stats.byAction.manter_fontes,
  };

  return (
    <div className="mx-auto w-full max-w-[1480px] px-4 pt-6 pb-14 sm:px-8 sm:pt-8">
      <header>
        <p className="text-[13px] text-ink-faint">Auditoria</p>
        <h1 className="display mt-1.5 text-[clamp(26px,2.6vw,34px)] text-ink leading-[1.1]">
          Respostas registradas
        </h1>
        <p className="mt-2 max-w-[70ch] text-[14px] text-ink-soft">
          Cada pergunta feita à Lina fica registrada com a decisão, o motivo, as
          fontes citadas, o modelo e o tempo.{" "}
          {stats.total ? (
            <span className="text-ink">
              {stats.byAction.abster_e_encaminhar} de {stats.total} perguntas
              foram encaminhadas à equipe{range ? " no período" : ""}.
            </span>
          ) : null}
        </p>
        <nav aria-label="Decisão" className="mt-4 flex flex-wrap gap-2">
          {TABS.map((t) => {
            const on = t === tab;
            return (
              <Link
                key={t.label}
                href={link({ action: t.action })}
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
                  {counts[t.label]}
                </span>
              </Link>
            );
          })}
          <PeriodFilter
            path="/equipe/respostas"
            params={{ action: tab.action }}
            value={range}
            today={today}
          />
        </nav>
      </header>

      <div className="mt-6 grid gap-5 lg:grid-cols-[380px_minmax(0,1fr)]">
        <section
          aria-label="Lista de respostas"
          className="flex max-h-[520px] flex-col self-start overflow-hidden rounded-[14px] border border-border bg-surface lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-92px)]"
        >
          {items.length === 0 ? (
            <div className="flex flex-col items-center px-6 py-10 text-center">
              <span className="grid size-12 place-items-center rounded-[12px] bg-surface-2 text-ink-soft">
                <Icon name="history" size={22} />
              </span>
              <p className="mt-4 font-medium text-[14.5px] text-ink">
                {page > 1
                  ? "Esta página está vazia"
                  : range
                    ? "Nada neste período"
                    : "Nada registrado aqui"}
              </p>
              <p className="mt-1 text-[13px] text-ink-soft">
                {page > 1
                  ? "A lista encolheu desde que você abriu."
                  : range
                    ? "Escolha outras datas ou veja todas as respostas."
                    : "Quando a Lina responder, a pergunta aparece aqui."}
              </p>
              <Link
                href={
                  page > 1
                    ? link({ action: tab.action })
                    : range
                      ? href({ action: tab.action })
                      : "/chat"
                }
                scroll={false}
                className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-full border border-border px-3.5 text-[13px] text-ink-soft transition-colors hover:border-border-strong hover:text-ink"
              >
                {page > 1
                  ? "Voltar à primeira página"
                  : range
                    ? "Limpar período"
                    : "Testar a Lina"}
              </Link>
            </div>
          ) : (
            <ol className="min-h-0 flex-1 divide-y divide-border overflow-y-auto">
              {items.map((it) => {
                const on = it.id === selectedId;
                return (
                  <li key={it.id}>
                    <Link
                      href={link({ action: tab.action, page, id: it.id })}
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
                            "line-clamp-2 text-[14px] text-ink leading-snug",
                            on && "font-medium",
                          )}
                        >
                          {clean(it.question)}
                        </span>
                        <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">
                          {dateBR(it.createdAt).slice(0, 5)}{" "}
                          {timeBR(it.createdAt)}
                        </span>
                      </span>
                      <span className="mt-1.5 flex min-w-0 items-center gap-2">
                        <DecisionChip action={it.action} short />
                        <span className="truncate text-[12px] text-ink-soft">
                          {reasonOf(it)}
                        </span>
                      </span>
                      <span className="mt-1 flex gap-3 text-[12px] text-ink-faint">
                        <span className="min-w-0 flex-1 truncate">
                          {it.sources.length ? sourcesOf(it) : "sem fonte"} ·{" "}
                          {modelName(it.model)}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {seconds(it.latencyMs)}
                        </span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ol>
          )}
          <Pager
            page={page}
            totalPages={list.meta.totalPages}
            href={(p) => link({ action: tab.action, page: p })}
            label="Páginas de respostas"
            className="border-border border-t px-2 py-1.5"
          />
        </section>

        <section aria-label="Detalhe" className="min-w-0">
          {selected ? (
            <Detail it={selected} now={now} />
          ) : (
            <div className="grid h-64 place-items-center rounded-[14px] border border-border bg-surface px-6 text-center text-[14px] text-ink-soft">
              {askedId
                ? "Não achei essa resposta. Ela pode ter sido apagada."
                : "Escolha uma resposta na lista."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
