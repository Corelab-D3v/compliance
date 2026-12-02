import { z } from "zod";
import {
	AssistantSettingsSchema,
	DefaultsSchema,
	ModelOptionSchema,
} from "@/infra/assistant/assistant-models.js";
import { DateTimeSchema } from "@/shared/schemas/common.js";

/** Corpo do PATCH: a configuração inteira (ids da allowlist do assistente). */
export const UpdateAssistantSettingsBodySchema = AssistantSettingsSchema;

export const AssistantSettingsResponseSchema = z.object({
	/** O que o admin salvou; null = nunca salvo, o assistente segue as envs (`defaults`). */
	settings: AssistantSettingsSchema.nullable(),
	updatedAt: DateTimeSchema.nullable(),
	/** Padrão das envs do assistente; null se ele não respondeu. */
	defaults: DefaultsSchema.nullable(),
	/** Allowlist com rótulos (do assistente, em cache); [] se ele nunca respondeu. */
	options: z.array(ModelOptionSchema),
});

export type UpdateAssistantSettingsBody = z.infer<
	typeof UpdateAssistantSettingsBodySchema
>;
export type AssistantSettingsResponse = z.infer<
	typeof AssistantSettingsResponseSchema
>;
