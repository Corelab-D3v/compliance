"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import { LockedAction } from "@/components/ui/locked-action";
import { Pill } from "@/components/ui/pill";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { dateBR } from "@/lib/format";
import { nextItems, nextVersion } from "../lib/numbering";
import {
  type DraftResult,
  publishFaqDrafts,
} from "../services/faq-drafts.action";
import type { DraftText, FaqDraft, FaqDraftStatus, FaqInfo } from "../types";
import { DraftCard } from "./draft-card";

const TABS: { status: FaqDraftStatus; label: string }[] = [
  { status: "rascunho", label: "Em revisão" },
  { status: "aprovado", label: "Publicados" },
  { status: "descartado", label: "Descartados" },
];

const EMPTY: Record<FaqDraftStatus, string> = {
  rascunho:
    "Nada esperando revisão. Quando alguém da equipe responder uma dúvida na fila e tocar em Propor ao FAQ, o rascunho aparece aqui.",
  aprovado: "Nenhum rascunho virou item do FAQ ainda.",
  descartado: "Nenhum rascunho descartado.",
};

type DraftsBoardProps = {
  drafts: FaqDraft[];
  faq: FaqInfo;
  canEdit: boolean;
};

export function DraftsBoard({ drafts, faq, canEdit }: DraftsBoardProps) {
  const [tab, setTab] = useState<FaqDraftStatus>("rascunho");
  const [edits, setEdits] = useState<Record<string, DraftText>>({});
  // Guarda os de fora, não os de dentro: rascunho novo já entra marcado
  const [excluded, setExcluded] = useState<Set<string>>(() => new Set());
  const [confirming, setConfirming] = useState(false);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<DraftResult | null>(null);

  const inReview = drafts
    .filter((d) => d.status === "rascunho")
    // Mesma ordem em que a API numera: o mais antigo primeiro
    .toSorted((a, b) => a.createdAt.localeCompare(b.createdAt));
  const selected = inReview.filter(
    (d) => !excluded.has(d.id) && d.personalData.length === 0,
  );
  const blocked = inReview.filter((d) => d.personalData.length > 0).length;
  const unsaved = selected.some((d) => edits[d.id]);
  const shown =
    tab === "rascunho" ? inReview : drafts.filter((d) => d.status === tab);
  const count = (s: FaqDraftStatus) =>
    s === "rascunho"
      ? inReview.length
      : drafts.filter((d) => d.status === s).length;

  const version = faq ? nextVersion(faq.version) : null;
  const items = faq?.lastItem ? nextItems(faq.lastItem, selected.length) : [];

  const settle = (id: string) => setEdits(({ [id]: _, ...rest }) => rest);

  const publish = () =>
    start(async () => {
      const r = await withSession(() =>
        publishFaqDrafts(selected.map((d) => d.id)),
      );
      setResult(r);
      setConfirming(false);
      if (r.ok) setTab("aprovado");
    });

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
      <aside
        aria-labelledby="publish-title"
        className="card p-5 lg:sticky lg:top-[76px] lg:col-start-2 lg:row-start-1"
      >
        <h2 id="publish-title" className="font-medium text-[15px] text-ink">
          Próxima versão do FAQ
        </h2>
        {version ? (
          <p className="mt-2 flex items-baseline gap-2.5">
            <span className="serif text-[32px] text-ink tabular-nums leading-none">
              v{version}
            </span>
            <span className="text-[13px] text-ink-soft">
              substitui a v{faq?.version} a partir de hoje
            </span>
          </p>
        ) : (
          <p className="mt-2 text-[13px] text-ink-soft">
            Não consegui ler o FAQ vigente agora. A versão sai na publicação.
          </p>
        )}

        <div className="mt-4 border-border border-t pt-4">
          {selected.length ? (
            <ol className="space-y-2">
              {selected.map((d, i) => (
                <li key={d.id} className="flex gap-2.5 text-[13.5px]">
                  <span className="w-11 shrink-0 text-teal-strong tabular-nums">
                    {items[i] ? `§${items[i]}` : "§"}
                  </span>
                  <span className="min-w-0 truncate text-ink">
                    {edits[d.id]?.question ?? d.question}
                  </span>
                </li>
              ))}
            </ol>
          ) : (
            <p className="text-[13px] text-ink-soft">
              {inReview.length
                ? "Marque os rascunhos que entram na versão."
                : "Sem rascunhos para publicar."}
            </p>
          )}
          {blocked ? (
            <p className="mt-3 flex items-center gap-1.5 text-[12.5px] text-danger">
              <Icon name="alert" size={14} />
              {blocked === 1
                ? "1 rascunho com dado pessoal fica de fora."
                : `${blocked} rascunhos com dado pessoal ficam de fora.`}
            </p>
          ) : null}
        </div>

        <p className="mt-4 text-[12.5px] text-ink-soft leading-relaxed">
          A versão atual continua guardada para perguntas sobre datas passadas.
          Depois de publicar, a Lina reindexa e a próxima pessoa já recebe a
          resposta com fonte.
        </p>

        <div className="mt-4">
          {!canEdit ? (
            <LockedAction
              wrapperClassName="w-full"
              className="h-11 w-full rounded-[8px] text-[14px]"
            >
              Aprovar e publicar
            </LockedAction>
          ) : confirming ? (
            <fieldset className="animate-fade rounded-[10px] bg-orange-soft p-3.5">
              <legend className="sr-only">Confirmar publicação</legend>
              <p className="text-[13px] text-ink">
                Publicar a v{version ?? "nova"} com{" "}
                {selected.length === 1
                  ? "1 item novo"
                  : `${selected.length} itens novos`}
                ? Isso muda a base oficial que a Lina cita.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => setConfirming(false)}
                  disabled={pending}
                  className="h-10 flex-1 rounded-[8px] border border-border-strong bg-surface text-[13.5px] text-ink transition-[scale,background-color] duration-150 hover:bg-surface-2 active:scale-[0.97]"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  onClick={publish}
                  disabled={pending}
                  className="h-10 flex-1 rounded-[8px] bg-teal font-medium text-[13.5px] text-on-accent transition-[scale,background-color] duration-150 hover:bg-teal-strong active:scale-[0.97] disabled:opacity-60"
                >
                  {pending ? "Publicando…" : "Publicar agora"}
                </button>
              </div>
            </fieldset>
          ) : (
            <button
              type="button"
              disabled={!selected.length || unsaved}
              onClick={() => {
                setResult(null);
                setConfirming(true);
              }}
              aria-describedby={unsaved ? "publish-unsaved" : undefined}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-[8px] bg-teal font-medium text-[14px] text-on-accent transition-[scale,background-color] duration-150 hover:bg-teal-strong active:scale-[0.97] disabled:opacity-40"
            >
              <Icon name="check" size={16} />
              Aprovar e publicar
              {selected.length ? ` (${selected.length})` : ""}
            </button>
          )}
          {unsaved && !confirming && canEdit ? (
            <p
              id="publish-unsaved"
              className="mt-2 text-[12.5px] text-ink-soft"
            >
              Salve as alterações antes de publicar.
            </p>
          ) : null}
          {result ? (
            <p
              role="status"
              className={cn(
                "mt-3 animate-fade rounded-[8px] px-3.5 py-2.5 text-[13px]",
                result.ok
                  ? "bg-teal-soft text-teal-strong"
                  : "bg-danger/10 text-danger",
              )}
            >
              {result.message}
              {!result.ok && result.login ? (
                <>
                  {" "}
                  <Link
                    href="/equipe/entrar?volta=%2Fequipe%2Ffaq"
                    className="font-medium underline-offset-2 hover:underline"
                  >
                    Entrar
                  </Link>
                </>
              ) : null}
            </p>
          ) : null}
        </div>
      </aside>

      <section aria-label="Rascunhos" className="min-w-0 lg:row-start-1">
        <div className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <button
              key={t.status}
              type="button"
              aria-pressed={tab === t.status}
              onClick={() => setTab(t.status)}
              className={cn(
                "inline-flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[13px] transition-colors duration-150",
                tab === t.status
                  ? "bg-teal-strong text-on-accent"
                  : "border border-border bg-surface text-ink-soft hover:text-ink",
              )}
            >
              {t.label}
              <span className="tabular-nums opacity-80">{count(t.status)}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 space-y-4">
          {shown.length === 0 ? (
            <div className="card flex flex-col items-center px-6 py-12 text-center">
              <span className="grid size-11 place-items-center rounded-[10px] bg-surface-2 text-ink-soft">
                <Icon name="bulb" size={20} />
              </span>
              <p className="mt-3 max-w-[46ch] text-[14px] text-ink-soft">
                {EMPTY[tab]}
              </p>
              {tab === "rascunho" ? (
                <Link
                  href="/equipe/fila"
                  className="mt-3 inline-flex items-center gap-1.5 text-[13.5px] text-teal underline-offset-2 hover:underline"
                >
                  Ir para a fila <Icon name="arrowRight" size={14} />
                </Link>
              ) : null}
            </div>
          ) : tab === "rascunho" ? (
            shown.map((d) => (
              <DraftCard
                key={d.id}
                draft={d}
                value={
                  edits[d.id] ?? { question: d.question, answer: d.answer }
                }
                dirty={Boolean(edits[d.id])}
                onChange={(v) => setEdits((e) => ({ ...e, [d.id]: v }))}
                onSettled={() => settle(d.id)}
                included={!excluded.has(d.id)}
                onToggle={(on) =>
                  setExcluded((prev) => {
                    const next = new Set(prev);
                    if (on) next.delete(d.id);
                    else next.add(d.id);
                    return next;
                  })
                }
                canEdit={canEdit}
              />
            ))
          ) : (
            <ul className="card divide-y divide-border">
              {shown.map((d) => (
                <li key={d.id} className="flex gap-3.5 px-5 py-4">
                  <Pill tone={d.status === "aprovado" ? "green" : "gray"}>
                    {d.status === "aprovado" ? `§${d.item}` : "Descartado"}
                  </Pill>
                  <div className="min-w-0 flex-1">
                    <p
                      className={cn(
                        "font-medium text-[14px]",
                        d.status === "aprovado" ? "text-ink" : "text-ink-soft",
                      )}
                    >
                      {d.question}
                    </p>
                    <p className="mt-0.5 line-clamp-2 text-[13px] text-ink-soft">
                      {d.answer}
                    </p>
                  </div>
                  <span className="shrink-0 text-[12px] text-ink-faint tabular-nums">
                    {dateBR(d.updatedAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
