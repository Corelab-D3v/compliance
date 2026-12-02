import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";

export const ModelOptionSchema = z.object({
	id: z.string(),
	label: z.string(),
	available: z.boolean(),
});

export const AssistantSettingsSchema = z.object({
	ensemble: z.boolean(),
	graphRag: z.boolean(),
	model: z.string().min(1).max(200),
	members: z.array(z.string().min(1).max(200)).min(2).max(3),
});

/** Padrão das envs do assistente: ENSEMBLE_MEMBERS pode ter qualquer tamanho, sem derrubar a lista. */
export const DefaultsSchema = AssistantSettingsSchema.extend({
	members: z.array(z.string()),
});

const CatalogSchema = z.object({
	options: z.array(ModelOptionSchema),
	defaults: DefaultsSchema,
});

export type ModelOption = z.infer<typeof ModelOptionSchema>;
export type AssistantSettings = z.infer<typeof AssistantSettingsSchema>;
export type ModelCatalog = z.infer<typeof CatalogSchema>;

/**
 * Fala com o assistente sobre a configuração do painel. A allowlist mora só lá (`GET /models`);
 * aqui fica em cache. `notify` = o mesmo aviso do reindex: o assistente relê `GET /settings/assistant`.
 */
export interface IAssistantModels {
	/** Allowlist e padrão das envs; null se o assistente não respondeu. */
	catalog(): Promise<ModelCatalog | null>;
	/** Nunca lança: se o aviso se perder, o assistente relê sozinho em até 60 s. */
	notify(): Promise<void>;
}

export const noopAssistantModels: IAssistantModels = {
	async catalog() {
		return null;
	},
	async notify() {},
};

const OK_TTL_MS = 5 * 60_000;
const FAIL_TTL_MS = 30_000;

export function assistantModels(o: {
	assistantUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	now?: () => number;
	logger: FastifyBaseLogger;
}): IAssistantModels {
	const now = o.now ?? Date.now;
	const doFetch = o.fetchImpl ?? fetch;
	const headers = { "x-internal-key": o.internalKey };
	let cached: { value: ModelCatalog | null; expires: number } | null = null;

	return {
		async catalog() {
			if (cached && cached.expires > now()) return cached.value;
			let value: ModelCatalog | null = null;
			try {
				const res = await doFetch(new URL("/models", o.assistantUrl), {
					headers,
					signal: AbortSignal.timeout(o.timeoutMs ?? 3000),
				});
				if (res.ok) value = CatalogSchema.parse(await res.json());
				else
					o.logger.warn(
						{ status: res.status },
						"assistente recusou GET /models",
					);
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao ler os modelos do assistente",
				);
			}
			// Falha: mantém a última lista boa e tenta de novo em 30 s (leitura pública não pode cair)
			const expires = now() + (value ? OK_TTL_MS : FAIL_TTL_MS);
			cached = { value: value ?? cached?.value ?? null, expires };
			return cached.value;
		},

		async notify() {
			try {
				const res = await doFetch(
					new URL("/settings/refresh", o.assistantUrl),
					{
						method: "POST",
						headers,
						signal: AbortSignal.timeout(o.timeoutMs ?? 5000),
					},
				);
				if (!res.ok)
					o.logger.warn(
						{ status: res.status },
						"assistente recusou o aviso de configuração",
					);
			} catch (error) {
				o.logger.warn(
					{ err: (error as Error).message },
					"falha ao avisar o assistente da configuração",
				);
			}
		},
	};
}
