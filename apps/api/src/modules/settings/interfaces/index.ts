import type { AssistantSettings } from "@/infra/assistant/assistant-models.js";
import type { AssistantSettingsRow } from "@/infra/db/schema/index.js";
import type { AssistantSettingsResponse } from "@/modules/settings/schemas/index.js";

export interface ISettingsRepository {
	get(): Promise<AssistantSettingsRow | null>;
	save(settings: AssistantSettings, updatedBy: string): Promise<void>;
}

export interface ISettingsService {
	get(): Promise<AssistantSettingsResponse>;
	update(
		settings: AssistantSettings,
		updatedBy: string,
	): Promise<AssistantSettingsResponse>;
}
