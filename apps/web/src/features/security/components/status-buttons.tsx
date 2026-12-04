"use client";

import Link from "next/link";
import { useActionState } from "react";
import { LockedAction } from "@/components/ui/locked-action";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import {
  type IncidentActionState,
  updateIncident,
} from "../services/incidents.action";
import type { IncidentStatus } from "../types";

const fisico =
  "flex h-11 items-center rounded-[6px] px-4 transition-[transform,box-shadow] duration-150 active:translate-y-[2px] disabled:opacity-50";

export function StatusButtons({
  id,
  status,
  back,
  readOnly,
}: {
  id: string;
  status: IncidentStatus;
  back: string;
  /** Modo leitura: as mesmas ações, travadas. */
  readOnly?: boolean;
}) {
  const [state, action, pending] = useActionState<
    IncidentActionState,
    FormData
  >((prev, form) => withSession(() => updateIncident(prev, form)), {
    status: "idle",
  });
  if (readOnly)
    return (
      <div className="flex flex-wrap items-center justify-end gap-2.5">
        {(status === "open"
          ? ["Assumir análise", "Encerrar ocorrência"]
          : status === "resolved"
            ? ["Reabrir"]
            : ["Encerrar ocorrência"]
        ).map((label) => (
          <LockedAction key={label} className="h-11 rounded-[6px] px-4">
            <span className="placa text-[11.5px]">{label}</span>
          </LockedAction>
        ))}
      </div>
    );
  return (
    <form
      action={action}
      className="flex flex-wrap items-center justify-end gap-2.5"
    >
      <input type="hidden" name="id" value={id} />
      {state.status !== "idle" ? (
        <p
          role="status"
          className={cn(
            "mr-auto text-[13px]",
            state.status === "error" ? "text-danger" : "text-ink-soft",
          )}
        >
          {state.message}
          {state.status === "error" && state.login ? (
            <>
              {" "}
              <Link
                href={`/equipe/entrar?volta=${encodeURIComponent(back)}`}
                className="font-medium text-teal underline-offset-2 hover:underline"
              >
                Entrar
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
      {status === "open" ? (
        <button
          type="submit"
          name="status"
          value="acknowledged"
          disabled={pending}
          className={cn(
            fisico,
            "bg-inox text-ink shadow-[0_4px_0_var(--inox-escuro)]",
          )}
        >
          <span className="placa text-[11.5px]">Assumir análise</span>
        </button>
      ) : null}
      {status !== "resolved" ? (
        <button
          type="submit"
          name="status"
          value="resolved"
          disabled={pending}
          className={cn(
            fisico,
            "bg-placa text-placa-ink shadow-[0_4px_0_var(--painel)]",
          )}
        >
          <span className="placa text-[11.5px]">
            {pending ? "Registrando…" : "Encerrar ocorrência"}
          </span>
        </button>
      ) : (
        <button
          type="submit"
          name="status"
          value="open"
          disabled={pending}
          className={cn(fisico, "text-ink-soft hover:text-ink")}
        >
          <span className="placa text-[11.5px]">Reabrir</span>
        </button>
      )}
    </form>
  );
}
