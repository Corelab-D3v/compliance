import { eq } from "drizzle-orm";
import type { AssistantSettings } from "@/infra/assistant/assistant-models.js";
import type { Db } from "@/infra/db/client.js";
import { assistantSettings } from "@/infra/db/schema/index.js";
import type { ISettingsRepository } from "@/modules/settings/interfaces/index.js";

export class SettingsRepository implements ISettingsRepository {
	private db: Db;
	constructor({ db }: { db: Db }) {
		this.db = db;
	}

	async get() {
		const [row] = await this.db
			.select()
			.from(assistantSettings)
			.where(eq(assistantSettings.id, 1))
			.limit(1);
		return row ?? null;
	}

	async save(settings: AssistantSettings, updatedBy: string) {
		const values = { ...settings, updatedBy, updatedAt: new Date() };
		await this.db
			.insert(assistantSettings)
			.values({ id: 1, ...values })
			.onConflictDoUpdate({ target: assistantSettings.id, set: values });
	}
}
