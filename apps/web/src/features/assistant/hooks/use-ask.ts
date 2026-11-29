"use client";

import { useActionState } from "react";
import { askAction } from "../services/ask.action";
import { type AskState, conversationIdOf } from "../types";

const initialState: AskState = { status: "idle" };

export function useAsk() {
  const [state, formAction, isPending] = useActionState(
    askAction,
    initialState,
  );
  return {
    state,
    formAction,
    isPending,
    conversationId: conversationIdOf(state),
  };
}
