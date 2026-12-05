import { Icon } from "@/components/ui/icon";
import { DecisionBadge } from "@/features/handoffs/components/handoff-badges";
import { cn } from "@/lib/cn";
import { shortDay, timeBR } from "@/lib/format";
import { messageAnchor } from "../lib/reply";
import type { TeamReply } from "../types";
import { iconAction } from "./listen-button";

/** Resposta de uma pessoa da equipe: balão com contorno e ícone de equipe, nunca o rosto da Lina. */
export function TeamReplyBubble({
  reply,
  live,
  onReply,
  className,
}: {
  reply: TeamReply;
  /** Chegou agora pela consulta ao vivo: sobe e a borda brilha uma vez. Reaberta, aparece parada. */
  live?: boolean;
  /** Liga a ação "Responder" (chat): a próxima pergunta cita esta resposta. */
  onReply?: () => void;
  className?: string;
}) {
  const at = reply.resolvedAt ?? reply.updatedAt;
  return (
    <div
      className={cn("group/team flex gap-3", live && "team-arrive", className)}
    >
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-teal-soft text-teal-strong"
      >
        <Icon name="users" size={16} />
      </span>
      <div
        data-msg={messageAnchor({
          interactionId: reply.interactionId,
          kind: "equipe",
        })}
        tabIndex={-1}
        className="team-glow min-w-0 flex-1 rounded-[20px] rounded-tl-[6px] border border-teal-mist bg-surface px-4 py-3 outline-none focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2"
      >
        <div className="flex items-start gap-2">
          <p className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 text-[12.5px]">
            <span className="font-medium text-ink">Equipe de compliance</span>
            <time dateTime={at} className="text-ink-faint tabular-nums">
              respondeu em {shortDay(at)} às {timeBR(at)}
            </time>
          </p>
          {onReply ? (
            <button
              type="button"
              onClick={onReply}
              title="Responder"
              className={cn(
                iconAction,
                "-mt-1.5 -mr-2 transition-opacity duration-150 ease-out [@media(hover:hover)]:opacity-0 [@media(hover:hover)]:group-focus-within/team:opacity-100 [@media(hover:hover)]:group-hover/team:opacity-100",
              )}
            >
              <Icon name="reply" size={15} />
              <span className="sr-only">Responder à equipe</span>
            </button>
          ) : null}
        </div>
        {reply.decision ? (
          <DecisionBadge
            decision={reply.decision}
            client
            className="mt-2 mb-1"
          />
        ) : null}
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
      Aguardando a equipe
    </p>
  );
}
