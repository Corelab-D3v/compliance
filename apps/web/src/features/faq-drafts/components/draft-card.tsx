"use client";

import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import { LockedAction } from "@/components/ui/locked-action";
import { outlineButton } from "@/components/ui/page-header";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { protocolOf } from "@/lib/documents";
import { dateBR, timeBR } from "@/lib/format";
import {
  type DraftResult,
  discardFaqDraft,
  saveFaqDraft,
} from "../services/faq-drafts.action";
import type { DraftText, FaqDraft } from "../types";

const KIND_LABEL: Record<FaqDraft["personalData"][number]["kind"], string> = {
  cpf: "CPF",
  "e-mail": "e-mail",
  telefone: "telefone",
  nome: "nome de cliente",
};

const field =
  "block w-full rounded-[8px] border border-border-strong bg-surface px-3.5 text-[14.5px] text-ink transition-colors duration-150 placeholder:text-ink-faint hover:border-ink-faint focus-visible:border-teal read-only:border-border read-only:bg-surface-2";

type DraftCardProps = {
  draft: FaqDraft;
  /** Texto na tela (editado ou o salvo). */
  value: DraftText;
  dirty: boolean;
  onChange: (value: DraftText) => void;
  /** Depois de salvar ou descartar, a tela volta ao texto da API. */
  onSettled: () => void;
  included: boolean;
  onToggle: (included: boolean) => void;
  canEdit: boolean;
};

/** Um rascunho em revisão: texto editável, avisos e as ações de quem é da equipe. */
export function DraftCard({
  draft,
  value,
  dirty,
  onChange,
  onSettled,
  included,
  onToggle,
  canEdit,
}: DraftCardProps) {
  const id = useId();
  const [pending, start] = useTransition();
  const [result, setResult] = useState<DraftResult | null>(null);
  // Descartar não tem volta: pede o segundo toque
  const [confirming, setConfirming] = useState(false);
  const blocked = draft.personalData.length > 0;
  const ready =
    value.question.trim().length >= 3 && value.answer.trim().length >= 3;

  const run = (action: () => Promise<DraftResult>) =>
    start(async () => {
      const r = await withSession(action);
      setResult(r);
      if (r.ok) onSettled();
    });

  return (
    <article
      aria-labelledby={`${id}-q`}
      className={cn(
        "card p-5 transition-[border-color,box-shadow] duration-200",
        canEdit && included && !blocked && "border-teal/60",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {canEdit ? (
          <label
            className={cn(
              "inline-flex items-center gap-2.5 text-[13.5px]",
              blocked ? "cursor-not-allowed text-ink-faint" : "text-ink",
            )}
          >
            <input
              type="checkbox"
              checked={included && !blocked}
              disabled={blocked}
              onChange={(e) => onToggle(e.target.checked)}
              aria-describedby={blocked ? `${id}-pii` : undefined}
              className="size-4 accent-teal"
            />
            Entra na próxima versão
          </label>
        ) : (
          <span className="text-[13px] text-ink-soft">Rascunho</span>
        )}
        <p className="text-[12.5px] text-ink-faint tabular-nums">
          Proposto em {dateBR(draft.createdAt)}, {timeBR(draft.createdAt)}
          {draft.handoffId ? (
            <>
              {" · "}
              <Link
                href={`/equipe/fila?id=${draft.handoffId}`}
                className="text-teal underline-offset-2 hover:underline"
              >
                {protocolOf(draft.handoffId)}
              </Link>
            </>
          ) : null}
        </p>
      </div>

      <div className="mt-4 space-y-3.5">
        <div>
          <label
            id={`${id}-q`}
            htmlFor={`${id}-question`}
            className="mb-1.5 block text-[12.5px] text-ink-soft"
          >
            Pergunta (vira o título do item)
          </label>
          <input
            id={`${id}-question`}
            value={value.question}
            onChange={(e) => onChange({ ...value, question: e.target.value })}
            readOnly={!canEdit}
            maxLength={300}
            className={cn(field, "h-11 font-medium")}
          />
        </div>
        <div>
          <label
            htmlFor={`${id}-answer`}
            className="mb-1.5 block text-[12.5px] text-ink-soft"
          >
            Resposta
          </label>
          <textarea
            id={`${id}-answer`}
            value={value.answer}
            onChange={(e) => onChange({ ...value, answer: e.target.value })}
            readOnly={!canEdit}
            maxLength={5000}
            rows={4}
            aria-describedby={`${id}-rule`}
            className={cn(field, "min-h-[112px] resize-y py-3 leading-relaxed")}
          />
        </div>
      </div>

      {blocked ? (
        <div
          id={`${id}-pii`}
          className="mt-3.5 flex gap-2.5 rounded-[10px] bg-danger/10 px-3.5 py-3 text-[13px] text-danger"
        >
          <Icon name="alert" size={16} className="mt-px shrink-0" />
          <p>
            <span className="font-medium">
              Dado pessoal no texto: tire antes de aprovar.
            </span>{" "}
            O FAQ é público.{" "}
            {draft.personalData.map((p, i) => (
              <span key={`${p.kind}-${p.match}`}>
                {i > 0 ? "; " : ""}
                {KIND_LABEL[p.kind]} <q className="font-medium">{p.match}</q>
              </span>
            ))}
            {dirty ? ". Salve para conferir de novo." : "."}
          </p>
        </div>
      ) : null}

      <p
        id={`${id}-rule`}
        className="mt-3.5 flex gap-2.5 rounded-[10px] bg-orange-soft px-3.5 py-3 text-[13px] text-ink"
      >
        <Icon name="info" size={16} className="mt-px shrink-0 text-orange" />
        <span>
          <span className="font-medium">
            Ao publicar, isto vira regra oficial citável pela Lina.
          </span>{" "}
          <span className="text-ink-soft">
            Se a resposta vem da prática da equipe e não de um documento,
            confirme que ela deve mesmo valer como regra.
          </span>
        </span>
      </p>

      <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
        {result ? (
          <p
            role="status"
            className={cn(
              "mr-auto animate-fade text-[13px]",
              result.ok ? "text-success" : "text-danger",
            )}
          >
            {result.message}
            {!result.ok && result.login ? (
              <>
                {" "}
                <Link
                  href="/equipe/entrar?volta=%2Fequipe%2Ffaq"
                  className="font-medium text-teal underline-offset-2 hover:underline"
                >
                  Entrar
                </Link>
              </>
            ) : null}
          </p>
        ) : dirty ? (
          <p className="mr-auto text-[12.5px] text-ink-soft">
            Alterações não salvas.
          </p>
        ) : null}
        {canEdit ? (
          <>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                confirming
                  ? run(() => discardFaqDraft(draft.id))
                  : setConfirming(true)
              }
              onBlur={() => setConfirming(false)}
              className={cn(
                "inline-flex h-10 items-center gap-1.5 rounded-[8px] px-3.5 text-[13.5px] transition-[color,background-color,scale] duration-150 active:scale-[0.97] disabled:opacity-50",
                confirming
                  ? "bg-danger/10 font-medium text-danger"
                  : "text-ink-soft hover:bg-danger/10 hover:text-danger",
              )}
            >
              <Icon name="close" size={15} />
              {confirming ? "Descartar de vez?" : "Descartar"}
            </button>
            <button
              type="button"
              disabled={pending || !dirty || !ready}
              onClick={() => run(() => saveFaqDraft(draft.id, value))}
              className={cn(outlineButton, "disabled:opacity-40")}
            >
              <Icon name="check" size={15} />
              {pending ? "Salvando…" : "Salvar"}
            </button>
          </>
        ) : (
          <>
            <LockedAction className="h-10 rounded-[8px] px-3.5 text-[13.5px]">
              Descartar
            </LockedAction>
            <LockedAction className="h-10 rounded-[8px] px-3.5 text-[13.5px]">
              Salvar
            </LockedAction>
          </>
        )}
      </div>
    </article>
  );
}
