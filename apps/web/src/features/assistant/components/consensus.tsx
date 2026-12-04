import { Icon } from "@/components/ui/icon";
import { docKind } from "@/lib/documents";
import type { AnswerAction, Consensus } from "../types";

/** Nome curto do modelo: o assistente manda o id ("nvidia/nemotron-3-ultra-550b-a55b"). */
export function modelName(model: string) {
  const m = model.toLowerCase();
  if (m.includes("nemotron")) return "Nemotron";
  if (m.includes("gemini")) return "Gemini";
  if (m.includes("claude") && m.includes("sonnet")) return "Claude Sonnet";
  if (m.includes("claude")) return "Claude";
  return model;
}

const VOTO: Record<AnswerAction, string> = {
  responder: "respondeu",
  abster_e_encaminhar: "encaminhou à equipe",
  manter_fontes: "recusou o pedido",
};

/**
 * Sem maioria o assistente encaminha (motivo `ensemble_disagreement`). Abstenção de comum acordo
 * (o grupo vencedor é o das abstenções) não é discordância.
 */
export function disagreed(action: AnswerAction, c: Consensus) {
  if (action !== "abster_e_encaminhar") return false;
  const abstained = c.members.filter(
    (m) => m.action === "abster_e_encaminhar",
  ).length;
  return c.agreed < 2 || abstained < c.agreed;
}

export const consensusLabel = (agreed: number, total: number) =>
  agreed < 2
    ? `Os ${total} modelos não concordaram`
    : `${agreed} de ${total} modelos concordaram`;

/** "3 de 3 modelos concordaram", expansível com o voto e as citações de cada modelo. */
export function ConsensusNote({ consensus }: { consensus: Consensus }) {
  const { agreed, total, members } = consensus;
  return (
    <details className="group mt-2.5 text-[13px]">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded-sm text-ink-soft hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2">
        <Icon
          name="chevronDown"
          size={14}
          className="-rotate-90 transition-transform duration-200 ease-out group-open:rotate-0"
        />
        <span className="tabular-nums">{consensusLabel(agreed, total)}</span>
      </summary>
      <ul className="mt-2 space-y-1.5 border-border border-l-2 pl-3">
        {members.map((m, i) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: dois membros podem ser o mesmo modelo (temperaturas diferentes)
            key={i}
            className="text-ink-soft"
          >
            <span className="font-medium text-ink">{modelName(m.model)}</span>{" "}
            {m.action ? VOTO[m.action] : "não votou"}
            {m.items.length ? (
              <span className="text-ink-faint">
                {" · citou "}
                {m.items
                  .map((s) => `${docKind(s.document).label} ${s.item}`)
                  .join(", ")}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
    </details>
  );
}
