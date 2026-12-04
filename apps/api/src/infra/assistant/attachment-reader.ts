import type { FastifyBaseLogger } from "fastify";
import {
	type AttachmentExtraction,
	ExtractionDataSchema,
} from "@/modules/attachments/schemas/index.js";

/**
 * Pede ao assistente a leitura de um arquivo do visitante (`POST /attachment-extraction`, chave
 * interna; ele busca os bytes aqui mesmo, em GET /attachment/:id/download). Nunca lança: erro, timeout,
 * 503 ou resposta fora do formato → `indisponivel`. Nada do conteúdo vai para o log.
 */
export interface IAttachmentReader {
	readonly enabled: boolean;
	read(file: { id: string; mime: string }): Promise<AttachmentExtraction>;
}

const UNAVAILABLE: AttachmentExtraction = {
	status: "indisponivel",
	data: null,
};

export const noopAttachmentReader: IAttachmentReader = {
	enabled: false,
	read: async () => UNAVAILABLE,
};

export function assistantAttachmentReader(o: {
	assistantUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IAttachmentReader {
	return {
		enabled: true,
		async read({ id, mime }) {
			try {
				const res = await (o.fetchImpl ?? fetch)(
					new URL("/attachment-extraction", o.assistantUrl),
					{
						method: "POST",
						headers: {
							"x-internal-key": o.internalKey,
							"content-type": "application/json",
						},
						body: JSON.stringify({ attachmentId: id, mime }),
						// Maior que o timeout do modelo no assistente (60 s) mais a busca dos bytes
						signal: AbortSignal.timeout(o.timeoutMs ?? 90_000),
					},
				);
				if (!res.ok) {
					o.logger.warn(
						{ attachmentId: id, status: res.status },
						"assistente não leu o arquivo",
					);
					return UNAVAILABLE;
				}
				const parsed = ExtractionDataSchema.safeParse(await res.json());
				// Nunca loga as issues: podem trazer o conteúdo do arquivo
				if (!parsed.success) {
					o.logger.warn(
						{ attachmentId: id },
						"leitura do arquivo fora do formato",
					);
					return UNAVAILABLE;
				}
				return {
					status: parsed.data.legivel ? "lido" : "ilegivel",
					data: parsed.data,
				};
			} catch (error) {
				o.logger.warn(
					{ attachmentId: id, err: (error as Error).message },
					"falha ao pedir a leitura do arquivo",
				);
				return UNAVAILABLE;
			}
		},
	};
}
