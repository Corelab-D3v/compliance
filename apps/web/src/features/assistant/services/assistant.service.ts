import "server-only";
import { apiFetch } from "@/lib/api-client";
import { type AskInput, answerSchema } from "../types";

export function askQuestion(input: AskInput) {
  return apiFetch("/questions", answerSchema, {
    method: "POST",
    body: JSON.stringify(input),
  });
}
