"use client";

import Link from "next/link";
import { useActionState, useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { withSession } from "@/features/auth/lib/firebase";
import { cn } from "@/lib/cn";
import {
  type ActionState,
  uploadAttachment,
} from "../services/handoffs.action";

export function AttachmentUpload({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    (prev, form) => withSession(() => uploadAttachment(prev, form)),
    { status: "idle" },
  );
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={action}>
      <input type="hidden" name="id" value={id} />
      <label
        className={cn(
          "flex cursor-pointer items-center gap-2 rounded-[12px] border border-border-strong border-dashed px-3 py-2.5 text-[13px] text-ink-soft transition-colors hover:border-teal hover:text-ink",
          pending && "pointer-events-none opacity-60",
        )}
      >
        <Icon name="clip" size={16} />
        {pending
          ? "Conferindo o arquivo…"
          : "Anexar imagem ou PDF da equipe (até 10 MB)"}
        <input
          type="file"
          name="file"
          accept="image/png,image/jpeg,image/webp,application/pdf"
          className="sr-only"
          onChange={() => formRef.current?.requestSubmit()}
        />
      </label>
      {state.status !== "idle" ? (
        <p
          className={cn(
            "mt-2 text-[12.5px]",
            state.status === "error" ? "text-danger" : "text-ink",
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
    </form>
  );
}
