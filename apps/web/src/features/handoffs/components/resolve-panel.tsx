"use client";

import { useActionState, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { outlineButton, solidButton } from "@/components/ui/page-header";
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
};

/** A resposta da equipe e, se a dúvida for comum, o rascunho do novo item do FAQ. */
export function ResolvePanel({
  id,
  status,
  resolution,
  question,
  faqNextItem,
  faqVersion,
}: ResolvePanelProps) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    updateHandoff,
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
      <form action={action} className="card p-5">
        <input type="hidden" name="id" value={id} />
        <div className="flex items-center justify-between gap-3">
          <label htmlFor="resolution" className="font-semibold text-[14px]">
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
          readOnly={resolved}
          rows={4}
          placeholder="Escreva em português simples. Se a regra não existe nos documentos, diga isso e o que a pessoa pode fazer."
          className="mt-3 block w-full resize-y rounded-[14px] border border-border bg-surface-2 px-4 py-3 text-[14.5px] leading-relaxed outline-none transition-colors placeholder:text-ink-faint focus:border-teal read-only:bg-transparent"
        />
        {state.status !== "idle" ? (
          <p
            role="status"
            className={cn(
              "mt-3 rounded-[12px] px-3.5 py-2.5 text-[13px]",
              state.status === "error"
                ? "bg-pill-orange text-pill-orange-ink"
                : "bg-pill-green text-pill-green-ink",
            )}
          >
            {state.message}
          </p>
        ) : null}
        {!resolved ? (
          <div className="mt-4 flex flex-wrap justify-end gap-2">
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

      <div className="rounded-[18px] bg-callout p-5">
        <div className="flex items-start gap-3">
          <Icon name="bulb" size={22} className="mt-0.5 shrink-0 text-orange" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-[14px]">
              Transformar em item do FAQ
            </p>
            <p className="mt-0.5 text-[13px] text-ink-soft">
              A próxima pessoa que perguntar isso recebe a resposta na hora, com
              fonte.
            </p>
            <div className="mt-3 rounded-[12px] border border-border bg-surface px-4 py-3 text-[13.5px]">
              <p className="text-[12px] text-orange-strong">
                FAQ v{nextVersion} · §{faqNextItem}
              </p>
              <p className="mt-0.5 font-semibold">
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
              <button
                type="button"
                disabled={!ready || faqDone}
                onClick={() => setFaqDone(true)}
                className="inline-flex h-9 items-center gap-1.5 rounded-full bg-orange px-4 text-[13px] text-on-accent transition-transform active:scale-[0.97] disabled:opacity-40"
              >
                {faqDone ? "Publicado (simulado)" : "Publicar no FAQ"}
              </button>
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
