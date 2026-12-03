"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/icon";
import {
  dmyDate,
  type RulerVersion,
  VigenciaRuler,
  versionAt,
} from "@/components/ui/vigencia-ruler";
import { cn } from "@/lib/cn";
import { type Change, diffWords } from "@/lib/sections";

export function RulerDemo({
  title,
  versions,
  changes,
  today,
}: {
  title: string;
  versions: RulerVersion[];
  changes: Record<string, Change[]>;
  today: string;
}) {
  const [date, setDate] = useState(today);
  const v = versionAt(versions, date);
  const diff = v ? changes[v.id] : undefined;
  const prev = v ? versions[versions.indexOf(v) - 1] : undefined;

  return (
    <div className="card p-5 sm:p-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="serif text-[22px] text-ink leading-tight sm:text-[26px]">
            Arraste a data e veja a regra mudar
          </h2>
          <p className="mt-1 text-[14px] text-ink-soft">{title}</p>
        </div>
        <label className="flex h-10 items-center gap-2 rounded-[8px] border border-border-strong bg-surface px-3 font-mono text-[13px] text-ink">
          <span className="sr-only">Digitar a data das regras</span>
          <input
            type="date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="bg-transparent outline-none"
          />
        </label>
      </div>

      <VigenciaRuler
        versions={versions}
        date={date}
        today={today}
        onChange={setDate}
        size="lg"
        className="mt-8"
      />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-border border-t pt-5">
        <p className="text-[15px] text-ink" aria-live="polite">
          Em <span className="font-mono">{dmyDate(date)}</span>{" "}
          {v ? (
            <>
              valia a{" "}
              <span className="rounded-[4px] bg-teal-soft px-1.5 py-0.5 font-mono text-[13.5px] text-teal">
                versão {v.version}
              </span>
              <span className="text-ink-soft">
                {" "}
                · de {dmyDate(v.validFrom)}
                {v.validTo ? ` a ${dmyDate(v.validTo)}` : " em diante"}
              </span>
            </>
          ) : (
            <span className="text-ink-soft">
              nenhuma versão estava em vigor.
            </span>
          )}
        </p>
        <Link
          href={`/chat?data=${date}&q=${encodeURIComponent("Qual o prazo de resgate?")}`}
          className="inline-flex h-10 items-center gap-2 rounded-[8px] border border-border-strong px-4 text-[14px] text-ink transition-colors hover:bg-surface-2"
        >
          Perguntar com as regras desta data
          <Icon name="arrowRight" size={16} />
        </Link>
      </div>

      <div className="mt-6 grid gap-3 md:grid-cols-2">
        {diff?.length && prev ? (
          diff.map((c) => (
            <div
              key={c.heading}
              className="animate-fade rounded-[10px] border border-border bg-surface-2 p-4"
            >
              <p className="flex items-center justify-between gap-3">
                <span className="font-medium text-[14px] text-ink">
                  {c.heading}
                </span>
                <span className="font-mono text-[11px] text-ink-faint">
                  v{prev.version} → v{v?.version}
                </span>
              </p>
              <p className="mt-2 text-[13.5px] text-ink-soft leading-relaxed">
                {diffWords(c.before, c.after).map((s, i) =>
                  s.type === "same" ? (
                    // biome-ignore lint/suspicious/noArrayIndexKey: segmentos fixos do diff
                    <span key={i}> {s.text} </span>
                  ) : s.type === "del" ? (
                    <del
                      // biome-ignore lint/suspicious/noArrayIndexKey: segmentos fixos do diff
                      key={i}
                      className="text-ink-faint decoration-danger/70"
                    >
                      {s.text}
                    </del>
                  ) : (
                    <ins
                      // biome-ignore lint/suspicious/noArrayIndexKey: segmentos fixos do diff
                      key={i}
                      className="mx-0.5 rounded-[3px] bg-amber-soft px-0.5 font-semibold text-ink no-underline shadow-[inset_0_-2px_0_var(--amber)]"
                    >
                      {s.text}
                    </ins>
                  ),
                )}
              </p>
            </div>
          ))
        ) : (
          <p
            className={cn(
              "rounded-[10px] border border-border border-dashed p-4 text-[13.5px] text-ink-soft md:col-span-2",
            )}
          >
            {v
              ? `A v${v.version} é a primeira versão desta régua: tudo o que a Lina responder nesta data sai dela.`
              : "Nesta data o documento ainda não existia, então a Lina encaminharia a pergunta para a equipe."}
          </p>
        )}
      </div>
    </div>
  );
}
