import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";

/**
 * A pessoa ligou "Lembrar das minhas conversas"? Lido na API (GET /memory-consent/:uid, chave
 * interna). Nunca lança: erro ou API fora = desligado (sem consentimento confirmado, nada é lido
 * nem gravado). `fresh` ignora o cache (a gravação sempre confere na hora).
 */
export interface IMemoryConsent {
	enabled(uid: string, o?: { fresh?: boolean }): Promise<boolean>;
	/** Tira o uid do cache (memórias apagadas ou consentimento mudado). */
	forget(uid: string): void;
}

export const noopMemoryConsent: IMemoryConsent = {
	enabled: async () => false,
	forget() {},
};

const Schema = z.object({ enabled: z.boolean() });

export function apiMemoryConsent(o: {
	apiUrl: string;
	internalKey: string;
	ttlMs?: number;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
	now?: () => number;
}): IMemoryConsent {
	const ttl = o.ttlMs ?? 30_000;
	const now = o.now ?? Date.now;
	const cache = new Map<string, { enabled: boolean; at: number }>();
	return {
		async enabled(uid, { fresh = false } = {}) {
			const hit = cache.get(uid);
			if (!fresh && hit && now() - hit.at < ttl) return hit.enabled;
			try {
				const res = await (o.fetchImpl ?? fetch)(
					`${o.apiUrl}/memory-consent/${encodeURIComponent(uid)}`,
					{
						headers: { "x-internal-key": o.internalKey },
						signal: AbortSignal.timeout(o.timeoutMs ?? 2000),
					},
				);
				if (!res.ok) {
					o.logger.warn(
						{ status: res.status },
						"memória: consentimento falhou",
					);
					return false;
				}
				const { enabled } = Schema.parse(await res.json());
				// shortcut: cache sem limite de tamanho (um booleano por pessoa logada); trocar por LRU se crescer
				cache.set(uid, { enabled, at: now() });
				return enabled;
			} catch (error) {
				// Falha não entra no cache: a próxima pergunta tenta de novo
				o.logger.warn(
					{ err: (error as Error).message },
					"memória: consentimento falhou",
				);
				return false;
			}
		},
		forget(uid) {
			cache.delete(uid);
		},
	};
}
