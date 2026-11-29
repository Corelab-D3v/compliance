/**
 * Contador em memória por chave, em janela fixa. Com o teto de chaves cheio, chave nova
 * recebe Infinity (descartar); as janelas vencidas são limpas quando o mapa enche.
 * shortcut: por processo, não compartilhado entre réplicas; trocar por Redis se a API escalar.
 */
export class WindowCounter {
	private windows = new Map<string, { start: number; count: number }>();
	private windowMs: number;
	private maxKeys: number;
	constructor(o: { windowMs: number; maxKeys: number }) {
		this.windowMs = o.windowMs;
		this.maxKeys = o.maxKeys;
	}

	/** Quantas vezes a chave apareceu na janela atual, contando esta. */
	hit(key: string): number {
		const now = Date.now();
		const w = this.windows.get(key);
		if (w && now - w.start < this.windowMs) return ++w.count;
		if (!w && this.windows.size >= this.maxKeys) {
			for (const [k, v] of this.windows)
				if (now - v.start >= this.windowMs) this.windows.delete(k);
			if (this.windows.size >= this.maxKeys) return Number.POSITIVE_INFINITY;
		}
		this.windows.set(key, { start: now, count: 1 });
		return 1;
	}
}
