import { AppError } from "@/core/errors/index.js";
import type {
	AssistantSettings,
	IAssistantModels,
	ModelOption,
} from "@/infra/assistant/assistant-models.js";
import type {
	ISettingsRepository,
	ISettingsService,
} from "@/modules/settings/interfaces/index.js";

/** Mesma regra do assistente (`invalidReason` em `apps/assistant/src/infra/ai/model-settings.ts`). */
export function invalidReason(
	s: AssistantSettings,
	options: ModelOption[],
): string | null {
	const ok = new Set(options.filter((o) => o.available).map((o) => o.id));
	if (!ok.has(s.model)) return `modelo fora da lista: ${s.model}`;
	if (new Set(s.members).size !== s.members.length) return "membro repetido";
	const bad = s.members.find((m) => !ok.has(m));
	return bad ? `membro fora da lista: ${bad}` : null;
}

/**
 * Configuração do assistente (modelo único x ensemble, GraphRAG). A API guarda; a allowlist é do
 * assistente. Escrita falha fechada (sem allowlist, 503); leitura nunca falha por causa dele.
 */
export class SettingsService implements ISettingsService {
	private repo: ISettingsRepository;
	private assistant: IAssistantModels;
	constructor({
		settingsRepository,
		assistantModels,
	}: {
		settingsRepository: ISettingsRepository;
		assistantModels: IAssistantModels;
	}) {
		this.repo = settingsRepository;
		this.assistant = assistantModels;
	}

	async get() {
		const [row, catalog] = await Promise.all([
			this.repo.get(),
			this.assistant.catalog(),
		]);
		return {
			settings: row
				? {
						ensemble: row.ensemble,
						graphRag: row.graphRag,
						model: row.model,
						members: row.members,
					}
				: null,
			updatedAt: row?.updatedAt ?? null,
			defaults: catalog?.defaults ?? null,
			options: catalog?.options ?? [],
		};
	}

	async update(settings: AssistantSettings, updatedBy: string) {
		const catalog = await this.assistant.catalog();
		if (!catalog)
			throw new AppError(
				"Assistente indisponível: não dá para conferir os modelos permitidos",
				503,
				"ASSISTANT_UNAVAILABLE",
			);
		const why = invalidReason(settings, catalog.options);
		if (why) throw new AppError(why, 400, "INVALID_SETTINGS");
		await this.repo.save(settings, updatedBy);
		// Depois de gravar: o assistente relê esta linha na hora
		await this.assistant.notify();
		return this.get();
	}
}
