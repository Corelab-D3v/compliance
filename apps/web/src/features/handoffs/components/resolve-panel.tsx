"use client";

import Link from "next/link";
import { useActionState, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import { LockedAction } from "@/components/ui/locked-action";
import { outlineButton, solidButton } from "@/components/ui/page-header";
import { withSession } from "@/features/auth/lib/firebase";
import {
  type DraftResult,
  proposeFaqDraft,
} from "@/features/faq-drafts/services/faq-drafts.action";
import { cn } from "@/lib/cn";
import {
  DECIDABLE,
  DECISION,
  DECISIONS,
  decisionMessage,
} from "../lib/decision";
import { type ActionState, updateHandoff } from "../services/handoffs.action";
import type { HandoffDecision, HandoffKind, HandoffStatus } from "../types";
import { DecisionBadge } from "./handoff-badges";

const PRESSED: Record<HandoffDecision, string> = {
  aprovado: "border-pill-green-ink/40 bg-pill-green text-pill-green-ink",
  complementacao:
    "border-pill-orange-ink/40 bg-pill-orange text-pill-orange-ink",
  recusado: "border-pill-purple-ink/40 bg-pill-purple text-pill-purple-ink",
};

type ResolvePanelProps = {
  id: string;
  status: HandoffStatus;
  kind: HandoffKind;
  resolution: string | null;
  decision: HandoffDecision | null;
  /** O que falta segundo a conferência sugerida: vira a lista da mensagem de complementação. */
  missing: string[];
  question: string;
  faqNextItem: string;
  faqVersion: string;
  canEdit: boolean;
};

/** A resposta da equipe e, se a dúvida for comum, a proposta de item do FAQ (vai para revisão). */
export function ResolvePanel({
  id,
  status,
  kind,
  resolution,
  decision: savedDecision,
  missing,
  question,
  faqNextItem,
  faqVersion,
  canEdit,
}: ResolvePanelProps) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    (prev, form) => withSession(() => updateHandoff(prev, form)),
    { status: "idle" },
  );
  const [text, setText] = useState(resolution ?? "");
  const [decision, setDecision] = useState<HandoffDecision | null>(null);
  const [proposing, startPropose] = useTransition();
  const [proposal, setProposal] = useState<DraftResult | null>(null);
  const proposed = proposal?.ok === true;
  const resolved = status === "resolved";
  const ready = text.trim().length >= 3;
  const decidable = DECIDABLE.has(kind) && !resolved;
  // A mensagem pronta só substitui texto vazio ou outra mensagem pronta: nunca o que a equipe escreveu
  const untouched = (t: string) =>
    !t.trim() || DECISIONS.some((d) => decisionMessage(d, missing) === t);
  const choose = (d: HandoffDecision) => {
    const next = decision === d ? null : d;
    setDecision(next);
    if (untouched(text)) setText(next ? decisionMessage(next, missing) : "");
  };
  const nextVersion = (() => {
    const [maj, min = "0"] = faqVersion.split(".");
    return `${maj}.${Number(min) + 1}`;
  })();

  return (
    <div className="space-y-5">
      <form
        action={action}
        className="overflow-hidden rounded-[14px] border border-border bg-surface"
      >
        <input type="hidden" name="id" value={id} />
        <div className="flex items-center justify-between gap-3 border-border border-b px-5 py-3.5">
          <label
            htmlFor="resolution"
            className="font-medium text-[14px] text-ink"
          >
            Resposta da equipe
          </label>
          {resolved ? (
            <span className="flex flex-wrap items-center justify-end gap-2">
              {savedDecision ? (
                <DecisionBadge decision={savedDecision} size="sm" />
              ) : null}
              <span className="inline-flex items-center gap-1.5 text-[13px] text-success">
                <Icon name="checkCircle" size={16} /> Resolvido
              </span>
            </span>
          ) : null}
        </div>
        {decidable ? (
          <fieldset className="border-border border-b px-5 py-3.5">
            <legend className="float-left mb-2.5 w-full text-[13px] text-ink-soft">
              Decisão do cadastro{" "}
              <span className="text-ink-faint">
                · preenche uma mensagem que você pode editar
              </span>
            </legend>
            <div className="clear-left flex flex-wrap gap-2">
              {DECISIONS.map((d) =>
                canEdit ? (
                  <button
                    key={d}
                    type="button"
                    aria-pressed={decision === d}
                    onClick={() => choose(d)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1.5 rounded-full border px-3.5 font-medium text-[13px] transition-[background-color,border-color,color,scale] duration-150 ease-out active:scale-[0.97]",
                      decision === d
                        ? PRESSED[d]
                        : "border-border-strong bg-surface text-ink-soft hover:border-ink-faint hover:text-ink",
                    )}
                  >
                    <Icon name={DECISION[d].icon} size={15} strokeWidth={2.2} />
                    {DECISION[d].action}
                  </button>
                ) : (
                  <LockedAction
                    key={d}
                    align="start"
                    className="h-9 rounded-full px-3.5 text-[13px]"
                  >
                    {DECISION[d].action}
                  </LockedAction>
                ),
              )}
            </div>
            {canEdit ? (
              <input type="hidden" name="decision" value={decision ?? ""} />
            ) : null}
          </fieldset>
        ) : null}
        <textarea
          id="resolution"
          name="resolution"
          value={text}
          onChange={(e) => setText(e.target.value)}
          readOnly={resolved || !canEdit}
          aria-describedby={
            !resolved && !canEdit ? "resolution-lock" : undefined
          }
          rows={4}
          placeholder={
            canEdit
              ? "Escreva em português simples. Se a regra não existe nos documentos, diga isso e o que a pessoa pode fazer."
              : "Só a equipe de compliance responde aqui. Entre com uma conta da equipe para escrever a resposta."
          }
          className="block min-h-[132px] w-full resize-y bg-surface px-5 py-4 text-[15px] text-ink leading-relaxed outline-none placeholder:text-ink-faint read-only:bg-surface-2"
        />
        {state.status !== "idle" ? (
          <p
            role="status"
            className={cn(
              "mx-5 mb-1 rounded-[8px] px-3.5 py-2.5 text-[13px]",
              state.status === "error"
                ? "bg-danger/10 text-danger"
                : "bg-teal-soft text-teal-strong",
            )}
          >
            {state.message}
            {state.status === "error" && state.login ? (
              <>
                {" "}
                <Link
                  href={`/equipe/entrar?volta=${encodeURIComponent(`/equipe/fila?id=${id}`)}`}
                  className="font-medium text-teal underline-offset-2 hover:underline"
                >
                  Entrar
                </Link>
              </>
            ) : null}
          </p>
        ) : null}
        {!resolved && !canEdit ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-border border-t px-5 py-3">
            <p
              id="resolution-lock"
              className="mr-auto flex items-center gap-1.5 text-[12px] text-ink-soft"
            >
              <Icon name="lock" size={13} className="text-ink-faint" />
              Modo leitura: só a equipe de compliance responde.
            </p>
            {status === "pending" ? (
              <LockedAction className="h-10 rounded-[8px] px-4 text-[13.5px]">
                Assumir
              </LockedAction>
            ) : null}
            <LockedAction className="h-10 rounded-[8px] px-4 text-[13.5px]">
              Responder e resolver
            </LockedAction>
          </div>
        ) : null}
        {!resolved && canEdit ? (
          <div className="flex flex-wrap items-center justify-end gap-2 border-border border-t px-5 py-3">
            <p className="mr-auto text-[12px] text-ink-soft">
              {decision
                ? `${DECISION[decision].label}: a decisão vai junto com a resposta.`
                : "Português simples. Cite o documento quando houver."}
            </p>
            {status === "pending" ? (
              <button
                type="submit"
                name="status"
                value="in_progress"
                disabled={pending}
                className={cn(outlineButton, "disabled:opacity-50")}
              >
                Assumir
              </button>
            ) : null}
            <button
              type="submit"
              name="status"
              value="resolved"
              disabled={pending || !ready}
              className={cn(solidButton, "disabled:opacity-40")}
            >
              <Icon name="check" size={16} />{" "}
              {pending ? "Salvando…" : "Responder e resolver"}
            </button>
          </div>
        ) : null}
      </form>

      {/* Caso de uma pessoa (cadastro, arquivo, documento) nunca vira FAQ público: só dúvida sem regra */}
      {kind === "sem_regra" ? (
        <div className="rounded-[14px] border border-border bg-surface p-5">
          <div className="flex items-start gap-3">
            <span className="grid size-9 shrink-0 place-items-center rounded-full bg-teal-soft text-teal">
              <Icon name="bulb" size={17} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-medium text-[14px] text-ink">
                Transformar em item do FAQ
              </p>
              <p className="mt-0.5 text-[13px] text-ink-soft">
                Vira um rascunho para revisão. Depois de aprovado, a próxima
                pessoa que perguntar isso recebe a resposta na hora, com fonte.
              </p>
              <div className="mt-3 rounded-[10px] bg-surface-2 px-4 py-3 text-[13.5px]">
                <p className="text-[12px] text-teal-strong">
                  Rascunho · previsto para o FAQ v{nextVersion} · §{faqNextItem}
                </p>
                <p className="mt-1 font-medium text-ink">
                  {question.replace(/\?$/, "")}
                </p>
                <p className="mt-1 text-ink-soft">
                  {text.trim() || "A resposta da equipe entra aqui."}
                </p>
              </div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] text-ink-soft">
                  A v{faqVersion} continua guardada.
                </p>
                {canEdit ? (
                  <button
                    type="button"
                    disabled={!ready || proposing || proposed}
                    onClick={() =>
                      startPropose(async () =>
                        setProposal(
                          await withSession(() =>
                            proposeFaqDraft(id, {
                              question,
                              answer: text,
                            }),
                          ),
                        ),
                      )
                    }
                    className="inline-flex h-9 items-center gap-1.5 rounded-full bg-teal px-4 font-medium text-[13px] text-on-accent transition-[background-color,scale] hover:bg-teal-strong active:scale-[0.97] disabled:opacity-40"
                  >
                    {proposed
                      ? "Rascunho criado"
                      : proposing
                        ? "Enviando…"
                        : "Propor ao FAQ"}
                  </button>
                ) : (
                  <LockedAction className="h-9 rounded-full px-4 text-[13px]">
                    Propor ao FAQ
                  </LockedAction>
                )}
              </div>
              {proposal ? (
                <p
                  role="status"
                  className={cn(
                    "mt-2 animate-fade text-[12.5px]",
                    proposal.ok ? "text-ink-soft" : "text-danger",
                  )}
                >
                  {proposal.message}{" "}
                  {proposal.ok ? (
                    <Link
                      href="/equipe/faq"
                      className="font-medium text-teal underline-offset-2 hover:underline"
                    >
                      Revisar em Rascunhos do FAQ
                    </Link>
                  ) : proposal.login ? (
                    <Link
                      href={`/equipe/entrar?volta=${encodeURIComponent(`/equipe/fila?id=${id}`)}`}
                      className="font-medium text-teal underline-offset-2 hover:underline"
                    >
                      Entrar
                    </Link>
                  ) : null}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
