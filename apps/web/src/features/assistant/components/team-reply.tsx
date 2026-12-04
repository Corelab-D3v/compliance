import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { shortDay, timeBR } from "@/lib/format";
import type { TeamReply } from "../types";

/** Resposta de uma pessoa da equipe: balão com contorno e ícone de equipe, nunca o rosto da Lina. */
export function TeamReplyBubble({
  reply,
  className,
}: {
  reply: TeamReply;
  className?: string;
}) {
  const at = reply.resolvedAt ?? reply.updatedAt;
  return (
    <div className={cn("flex animate-rise gap-3", className)}>
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-soft text-teal-strong"
      >
        <Icon name="users" size={16} />
      </span>
      <div className="min-w-0 flex-1 rounded-[20px] rounded-tl-[6px] border border-teal-mist bg-surface px-4 py-3">
        <p className="flex flex-wrap items-baseline gap-x-2 text-[12.5px]">
          <span className="font-medium text-ink">Equipe de compliance</span>
          <time dateTime={at} className="text-ink-faint tabular-nums">
            respondeu em {shortDay(at)} às {timeBR(at)}
          </time>
        </p>
        <p className="mt-1 whitespace-pre-line text-[15px] text-ink leading-relaxed">
          {reply.text}
        </p>
      </div>
    </div>
  );
}

/** Encaminhamento ainda aberto: uma linha discreta, sem animação. */
export function TeamWaiting({ className }: { className?: string }) {
  return (
    <p
      className={cn(
        "flex items-center gap-1.5 text-[12.5px] text-ink-faint",
        className,
      )}
    >
      <Icon name="clock" size={14} className="shrink-0" />
      Aguardando a equipe · a resposta aparece aqui
    </p>
  );
}
