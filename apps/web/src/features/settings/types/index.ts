import { z } from "zod";

export const assistantSettingsSchema = z.object({
  ensemble: z.boolean(),
  graphRag: z.boolean(),
  model: z.string(),
  members: z.array(z.string()),
});

export const settingsResponseSchema = z.object({
  settings: assistantSettingsSchema.nullable(),
  updatedAt: z.string().nullable(),
  defaults: assistantSettingsSchema.nullable(),
  options: z.array(
    z.object({ id: z.string(), label: z.string(), available: z.boolean() }),
  ),
});

export type AssistantSettings = z.infer<typeof assistantSettingsSchema>;
export type SettingsResponse = z.infer<typeof settingsResponseSchema>;
