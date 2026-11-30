"use client";

import { useActionState, useRef } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import {
  type ActionState,
  uploadAttachment,
} from "../services/handoffs.action";

export function AttachmentUpload({ id }: { id: string }) {
  const [state, action, pending] = useActionState<ActionState, FormData>(
    uploadAttachment,
    { status: "idle" },
  );
  const formRef = useRef<HTMLFormElement>(null);

  return (
    <form ref={formRef} action={action}>
      <input type="hidden" name="id" value={id} />
      <label
        className={cn(
          "flex cursor-pointer items-center gap-2 rounded-[2px] border-2 border-ink/25 border-dashed px-3 py-2.5 text-[13px] text-ink/75 transition-colors hover:border-ink/50 hover:text-ink",
          pending && "pointer-events-none opacity-60",
        )}
      >
        <Icon name="clip" size={16} />
        {pending
          ? "Conferindo o arquivo…"
          : "Grampear imagem ou PDF (até 10 MB)"}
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
        </p>
      ) : null}
    </form>
  );
}
