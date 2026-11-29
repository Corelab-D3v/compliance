import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import type { Answer, AnswerAction } from "../types";

const actionLabel: Record<AnswerAction, { label: string; tone: BadgeTone }> = {
  responder: { label: "Respondido com fonte", tone: "success" },
  abster_e_encaminhar: { label: "Encaminhado a um humano", tone: "warning" },
  manter_fontes: { label: "Instrução ignorada", tone: "danger" },
};

type AnswerCardProps = { question: string; answer: Answer };

export function AnswerCard({ question, answer }: AnswerCardProps) {
  const { label, tone } = actionLabel[answer.action];
  return (
    <Card aria-live="polite" className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium">{question}</p>
        <Badge tone={tone}>{label}</Badge>
      </div>
      {answer.rewrittenQuestion ? (
        <p className="text-muted text-sm">
          Entendi como: {answer.rewrittenQuestion}
        </p>
      ) : null}
      <p className="leading-relaxed">{answer.answer}</p>
      {answer.sources.length > 0 ? (
        <ul className="space-y-2 border-border border-t pt-3">
          {answer.sources.map((source) => (
            <li
              key={`${source.document}-${source.version}-${source.item}`}
              className="text-sm"
            >
              <span className="font-medium">
                {source.document} v{source.version}, item {source.item}
              </span>
              <blockquote className="mt-1 border-primary border-l-2 pl-3 text-muted">
                {source.excerpt}
              </blockquote>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
