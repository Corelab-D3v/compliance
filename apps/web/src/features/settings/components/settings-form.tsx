"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { Icon } from "@/components/ui/icon";
import { LockedAction } from "@/components/ui/locked-action";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import { dateBR, timeBR } from "@/lib/format";
import { saveAssistantSettings } from "../services/settings.action";
import type { AssistantSettings, SettingsResponse } from "../types";

function Switch({
  on,
  onChange,
  disabled,
  readOnly,
  label,
}: {
  on: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  /** Modo leitura: mostra o estado, com cadeado na dica, sem mudar. */
  readOnly?: boolean;
  label: string;
}) {
  const className = cn(
    "relative h-6 w-11 shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50",
    on ? "bg-teal" : "bg-border-strong",
  );
  const knob = (
    <span
      className={cn(
        "absolute top-0.5 left-0.5 size-5 rounded-full bg-surface shadow-sm transition-transform duration-200 ease-[var(--ease-out)]",
        on && "translate-x-5",
      )}
    />
  );
  if (readOnly)
    return (
      <LockedAction
        look="bare"
        role="switch"
        aria-checked={on}
        aria-label={label}
        className={className}
      >
        {knob}
      </LockedAction>
    );
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={className}
    >
      {knob}
    </button>
  );
}

function Card({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-[14px] border border-border bg-surface">
      <h2 className="border-border border-b px-5 py-3.5 font-semibold text-[15px] text-ink">
        {title}
      </h2>
      <div className="divide-y divide-border">{children}</div>
    </section>
  );
}

function Row({
  title,
  hint,
  control,
  children,
}: {
  title: string;
  hint: React.ReactNode;
  control?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <div className="px-5 py-4">
      <div className="flex items-start justify-between gap-6">
        <div className="min-w-0">
          <p className="font-medium text-[14.5px] text-ink">{title}</p>
          <p className="mt-0.5 max-w-[62ch] text-[13px] text-ink-soft leading-relaxed">
            {hint}
          </p>
        </div>
        {control}
      </div>
      {children}
    </div>
  );
}

const same = (a: AssistantSettings, b: AssistantSettings) =>
  a.ensemble === b.ensemble &&
  a.graphRag === b.graphRag &&
  a.model === b.model &&
  a.members.length === b.members.length &&
  a.members.every((m, i) => m === b.members[i]);

export function SettingsForm({
  initial,
  canEdit,
}: {
  initial: SettingsResponse;
  canEdit: boolean;
}) {
  const [data, setData] = useState(initial);
  const saved = data.settings ?? data.defaults;
  const [draft, setDraft] = useState<AssistantSettings | null>(saved);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const [saving, start] = useTransition();
  const options = data.options;
  const offline = !saved || options.length === 0;

  const dirty = useMemo(
    () => !!draft && !!saved && !same(draft, saved),
    [draft, saved],
  );
  const membersOk =
    !!draft && draft.members.length >= 2 && draft.members.length <= 3;

  if (!draft || offline)
    return (
      <p className="rounded-[14px] border border-border bg-surface-2 px-5 py-4 text-[14px] text-ink-soft">
        O assistente não respondeu agora, então não dá para ver nem mudar a
        configuração. Tente de novo em instantes.
      </p>
    );

  const set = (patch: Partial<AssistantSettings>) => {
    setMessage(null);
    setDraft({ ...draft, ...patch });
  };

  function toggleMember(id: string) {
    const has = draft?.members.includes(id);
    if (!draft) return;
    if (has) set({ members: draft.members.filter((m) => m !== id) });
    else if (draft.members.length < 3) set({ members: [...draft.members, id] });
  }

  function save() {
    if (!draft) return;
    start(async () => {
      const r = await withSession(() => saveAssistantSettings(draft));
      if (r.ok) {
        setData(r.data);
        setDraft(r.data.settings ?? r.data.defaults);
        setMessage({
          ok: true,
          text: "Salvo. A próxima pergunta já usa a configuração nova.",
        });
      } else setMessage({ ok: false, text: r.message });
    });
  }

  const readOnly = !canEdit;

  return (
    <div className="space-y-5">
      <Card title="Como ela busca">
        <Row
          title="Grafo na busca (GraphRAG)"
          hint={
            <>
              Além da semelhança do texto, a busca segue as ligações entre os
              itens: assuntos, citações e versões. Desligado, só o texto conta.{" "}
              <Link href="/busca" className="text-teal hover:underline">
                Ver como funciona
              </Link>
            </>
          }
          control={
            <Switch
              label="Grafo na busca"
              on={draft.graphRag}
              onChange={(v) => set({ graphRag: v })}
              disabled={saving}
              readOnly={readOnly}
            />
          }
        />
      </Card>

      <Card title="Quem responde">
        <Row
          title="Votação entre modelos"
          hint="Cada pergunta vai para 2 ou 3 modelos e só sai a resposta em que eles concordam. Mais segura, porém mais lenta e gasta a cota de todos."
          control={
            <Switch
              label="Votação entre modelos"
              on={draft.ensemble}
              onChange={(v) => set({ ensemble: v })}
              disabled={saving}
              readOnly={readOnly}
            />
          }
        />
        <Row
          title={draft.ensemble ? "Quem vota" : "Modelo"}
          hint={
            draft.ensemble
              ? `Escolha 2 ou 3. ${draft.members.length} de 3 escolhidos.`
              : "O modelo que responde todas as perguntas."
          }
        >
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {options.map((o) => {
              const on = draft.ensemble
                ? draft.members.includes(o.id)
                : draft.model === o.id;
              const full = draft.ensemble && !on && draft.members.length >= 3;
              const optionClass = cn(
                "flex w-full items-start gap-3 rounded-[10px] border px-3.5 py-3 text-left transition-colors disabled:cursor-not-allowed",
                on
                  ? "border-teal bg-teal-soft/50"
                  : "border-border hover:border-border-strong",
                (!o.available || full) && "opacity-50",
              );
              const content = (
                <>
                  <span
                    className={cn(
                      "mt-0.5 grid size-4 shrink-0 place-items-center border transition-colors",
                      draft.ensemble ? "rounded-[4px]" : "rounded-full",
                      on
                        ? "border-teal bg-teal text-on-accent"
                        : "border-border-strong bg-surface",
                    )}
                  >
                    {on ? (
                      draft.ensemble ? (
                        <Icon name="check" size={11} strokeWidth={3} />
                      ) : (
                        <span className="size-1.5 rounded-full bg-on-accent" />
                      )
                    ) : null}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[13.5px] text-ink leading-snug">
                      {o.label}
                    </span>
                    {!o.available ? (
                      <span className="text-[12px] text-ink-faint">
                        Sem chave no assistente
                      </span>
                    ) : null}
                  </span>
                </>
              );
              return (
                <li key={o.id}>
                  {readOnly ? (
                    <LockedAction
                      look="bare"
                      role={draft.ensemble ? "checkbox" : "radio"}
                      aria-checked={on}
                      align="start"
                      wrapperClassName="w-full"
                      className={optionClass}
                    >
                      {content}
                    </LockedAction>
                  ) : (
                    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: o papel muda entre checkbox e radio, os dois aceitam aria-checked
                    <button
                      type="button"
                      role={draft.ensemble ? "checkbox" : "radio"}
                      aria-checked={on}
                      disabled={saving || !o.available || full}
                      onClick={() =>
                        draft.ensemble
                          ? toggleMember(o.id)
                          : set({ model: o.id })
                      }
                      className={optionClass}
                    >
                      {content}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {draft.ensemble && !membersOk ? (
            <p className="mt-2 text-[12.5px] text-orange-strong">
              A votação precisa de pelo menos 2 modelos.
            </p>
          ) : null}
          <p className="mt-3 text-[12.5px] text-ink-faint">
            {draft.ensemble
              ? `Com a votação desligada, responde: ${options.find((o) => o.id === draft.model)?.label ?? draft.model}.`
              : `Membros guardados para a votação: ${draft.members.map((m) => options.find((o) => o.id === m)?.label ?? m).join(", ")}.`}
          </p>
        </Row>
      </Card>

      <div className="sticky bottom-4 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-border bg-surface/95 px-5 py-3 shadow-[0_8px_24px_rgb(0_0_0/0.06)] backdrop-blur">
        <p
          className={cn(
            "text-[13px]",
            message
              ? message.ok
                ? "text-success"
                : "text-danger"
              : "text-ink-faint",
          )}
          role="status"
        >
          {message
            ? message.text
            : dirty
              ? "Alterações não salvas."
              : data.settings && data.updatedAt
                ? `Alterada em ${dateBR(data.updatedAt)} às ${timeBR(data.updatedAt)}.`
                : "Seguindo o padrão do servidor."}
        </p>
        <div className="flex items-center gap-2">
          {dirty ? (
            <button
              type="button"
              onClick={() => {
                setDraft(saved);
                setMessage(null);
              }}
              disabled={saving}
              className="h-9 rounded-full px-4 text-[13.5px] text-ink-soft transition-colors hover:bg-surface-3 hover:text-ink"
            >
              Desfazer
            </button>
          ) : null}
          {readOnly ? (
            <LockedAction className="h-9 rounded-full px-4 font-medium text-[13.5px]">
              Salvar
            </LockedAction>
          ) : (
            <button
              type="button"
              onClick={save}
              disabled={!dirty || saving || !membersOk}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-teal px-4 font-medium text-[13.5px] text-on-accent transition-opacity disabled:opacity-40"
            >
              {saving ? (
                <span className="size-3.5 animate-spin rounded-full border-2 border-on-accent/40 border-t-on-accent" />
              ) : null}
              Salvar
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
