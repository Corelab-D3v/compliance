/**
 * Bytes de um arquivo que o visitante enviou, lidos pela API (GET /attachment/:id/download com a chave
 * interna, que responde 302 para um link assinado de 5 minutos do R2).
 * O redirect é seguido à mão: o fetch repassaria `x-internal-key` ao host do R2 (só tira `authorization`).
 */
export interface IAttachmentBytes {
	/** null: não achou, passou do tamanho ou falhou (nunca lança). */
	get(attachmentId: string, maxBytes: number): Promise<Buffer | null>;
}

export const noopAttachmentBytes: IAttachmentBytes = {
	get: async () => null,
};

export function apiAttachmentBytes(o: {
	apiUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
}): IAttachmentBytes {
	const f = o.fetchImpl ?? fetch;
	return {
		async get(attachmentId, maxBytes) {
			const signal = AbortSignal.timeout(o.timeoutMs ?? 15_000);
			try {
				// Só o UUID já validado entra na URL
				const first = await f(
					`${o.apiUrl}/attachment/${encodeURIComponent(attachmentId)}/download`,
					{
						headers: { "x-internal-key": o.internalKey },
						redirect: "manual",
						signal,
					},
				);
				const location = first.headers.get("location");
				if (first.status < 300 || first.status >= 400 || !location) return null;
				const res = await f(location, { redirect: "error", signal });
				if (!res.ok || !res.body) return null;
				if (Number(res.headers.get("content-length") ?? 0) > maxBytes)
					return null;
				// Conta enquanto lê: content-length pode faltar ou mentir
				const chunks: Uint8Array[] = [];
				let size = 0;
				for await (const chunk of res.body) {
					size += chunk.length;
					if (size > maxBytes) return null;
					chunks.push(chunk);
				}
				return Buffer.concat(chunks);
			} catch {
				return null;
			}
		},
	};
}
