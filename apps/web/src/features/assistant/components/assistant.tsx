"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useAsk } from "../hooks/use-ask";
import { AnswerCard } from "./answer-card";
import { TryExamples } from "./try-examples";

// Nova conversa = remontar o formulário com outra key: o useActionState volta ao estado inicial.
export function Assistant() {
  const [conversation, setConversation] = useState(0);
  return (
    <AskForm
      key={conversation}
      onNewConversation={() => setConversation((n) => n + 1)}
    />
  );
}

function AskForm({ onNewConversation }: { onNewConversation: () => void }) {
  const { state, formAction, isPending, conversationId } = useAsk();

  return (
    <div className="space-y-4">
      <Card>
        <form action={formAction} className="space-y-3">
          <input
            type="hidden"
            name="conversationId"
            value={conversationId ?? ""}
          />
          <label htmlFor="question" className="font-medium text-sm">
            Sua dúvida sobre as regras da estrutura
          </label>
          <Textarea
            id="question"
            name="question"
            rows={3}
            required
            minLength={3}
            maxLength={500}
            placeholder="Posso pedir resgate antes de 30 dias?"
            defaultValue={
              state.status === "idle" ? undefined : state.input?.question
            }
            aria-describedby={
              state.status === "error" ? "ask-error" : undefined
            }
          />
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <label htmlFor="referenceDate" className="text-muted">
              Data de referência (vazio = hoje)
            </label>
            <Input
              id="referenceDate"
              name="referenceDate"
              type="date"
              defaultValue={
                state.status === "idle" ? undefined : state.input?.referenceDate
              }
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            {state.status === "error" ? (
              <p id="ask-error" role="alert" className="text-danger text-sm">
                {state.message}
              </p>
            ) : (
              <span />
            )}
            <div className="flex items-center gap-2">
              {conversationId ? (
                <Button
                  variant="ghost"
                  disabled={isPending}
                  onClick={onNewConversation}
                >
                  Nova conversa
                </Button>
              ) : null}
              <Button type="submit" disabled={isPending}>
                {isPending ? "Consultando…" : "Perguntar"}
              </Button>
            </div>
          </div>
        </form>
      </Card>
      {state.status === "idle" ? (
        <TryExamples action={formAction} disabled={isPending} />
      ) : null}
      {state.status === "success" ? (
        <AnswerCard question={state.input.question} answer={state.data} />
      ) : null}
    </div>
  );
}
