import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { settingsResponseSchema } from "../types";

export function getAssistantSettings() {
  return apiGetCached("/settings/assistant", settingsResponseSchema, {
    life: "minutes",
    tags: ["settings"],
  });
}
