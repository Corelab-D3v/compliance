"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { LockedAction } from "@/components/ui/locked-action";
import { outlineButton, solidButton } from "@/components/ui/page-header";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { type ActionState, updateHandoff } from "../services/handoffs.action";
import type { HandoffStatus } from "../types";

type ResolvePanelProps = {
  id: string;
  status: HandoffStatus;
  resolution: string | null;
  question: string;
  faqNextItem: string;
  faqVersion: string;
  canEdit: boolean;
};

/** A resposta da equipe e, se a dúvida for comum, o rascunho do novo item do FAQ. */
export function ResolvePanel({
  id,
  status,
  resolution,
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
  const [faqDone, setFaqDone] = useState(false);
  const resolved = status === "resolved";
  const ready = text.trim().length >= 3;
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
            <span className="inline-flex items-center gap-1.5 text-[13px] text-success">
              <Icon name="checkCircle" size={16} /> Resolvido
            </span>
          ) : null}
        </div>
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
              Português simples. Cite o documento quando houver.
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
              A próxima pessoa que perguntar isso recebe a resposta na hora, com
              fonte.
            </p>
            <div className="mt-3 rounded-[10px] bg-surface-2 px-4 py-3 text-[13.5px]">
              <p className="text-[12px] text-teal-strong">
                FAQ v{nextVersion} · §{faqNextItem}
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
                  disabled={!ready || faqDone}
                  onClick={() => setFaqDone(true)}
                  className="inline-flex h-9 items-center gap-1.5 rounded-full bg-teal px-4 font-medium text-[13px] text-on-accent transition-[background-color,scale] hover:bg-teal-strong active:scale-[0.97] disabled:opacity-40"
                >
                  {faqDone ? "Publicado (simulado)" : "Publicar no FAQ"}
                </button>
              ) : (
                <LockedAction className="h-9 rounded-full px-4 text-[13px]">
                  Publicar no FAQ
                </LockedAction>
              )}
            </div>
            {faqDone ? (
              <p className="mt-2 animate-fade text-[12px] text-ink-soft">
                No protótipo a publicação é simulada para não alterar a base
                oficial. Na versão final vai para <code>POST /document</code> e
                a Lina reindexa sozinha.
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
