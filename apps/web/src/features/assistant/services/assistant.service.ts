import "server-only";
import { apiFetch } from "@/lib/api-client";
import { env } from "@/lib/env";
import { type AskInput, answerSchema } from "../types";

export function askQuestion(input: AskInput, clientIp?: string) {
  const headers: Record<string, string> =
    env.INTERNAL_API_KEY && clientIp
      ? { "x-internal-key": env.INTERNAL_API_KEY, "x-client-ip": clientIp }
      : {};
  return apiFetch(
    "/questions",
    answerSchema,
    { method: "POST", body: JSON.stringify(input), headers },
    env.ASSISTANT_URL,
  );
}
