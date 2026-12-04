import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import { AppError } from "@/core/errors/index.js";
import {
	type MemoryItem,
	MemoryItemSchema,
} from "@/modules/me/schemas/index.js";

/**
 * Memórias da pessoa guardadas no assistente (Qdrant, coleção separada da do corpus): listar e
 * apagar, sempre pelo uid (`/memory/:uid`, chave interna). Falha ou assistente fora → 503, para a
 * pessoa repetir; quem chama decide antes de mexer no banco. Nada do texto vai para o log.
 */
export interface IClientMemory {
	list(uid: string): Promise<MemoryItem[]>;
	deleteAll(uid: string): Promise<number>;
	deleteOne(uid: string, id: string): Promise<number>;
}

const unavailable = () =>
	new AppError(
		"Não consegui falar com a Lina agora. Tente de novo em instantes.",
		503,
		"MEMORY_UNAVAILABLE",
	);

/** Sem ASSISTANT_URL nada pode ter sido guardado: lista vazia e nada a apagar. */
export const noopClientMemory: IClientMemory = {
	list: async () => [],
	deleteAll: async () => 0,
	deleteOne: async () => 0,
};

const ListSchema = z.object({ data: z.array(MemoryItemSchema) });
const DeletedSchema = z.object({ deleted: z.number().int() });

export function assistantClientMemory(o: {
	assistantUrl: string;
	internalKey: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
	logger: FastifyBaseLogger;
}): IClientMemory {
	async function call<T>(
		path: string,
		method: "GET" | "DELETE",
		schema: z.ZodType<T>,
	) {
		try {
			const res = await (o.fetchImpl ?? fetch)(new URL(path, o.assistantUrl), {
				method,
				headers: { "x-internal-key": o.internalKey },
				signal: AbortSignal.timeout(o.timeoutMs ?? 5000),
			});
			if (!res.ok) {
				o.logger.warn(
					{ status: res.status, method },
					"memória: assistente falhou",
				);
				throw unavailable();
			}
			return schema.parse(await res.json());
		} catch (error) {
			if (error instanceof AppError) throw error;
			o.logger.warn(
				{ err: (error as Error).message, method },
				"memória: assistente fora",
			);
			throw unavailable();
		}
	}
	const base = (uid: string) => `/memory/${encodeURIComponent(uid)}`;
	return {
		list: async (uid) => (await call(base(uid), "GET", ListSchema)).data,
		deleteAll: async (uid) =>
			(await call(base(uid), "DELETE", DeletedSchema)).deleted,
		deleteOne: async (uid, id) =>
			(
				await call(
					`${base(uid)}/${encodeURIComponent(id)}`,
					"DELETE",
					DeletedSchema,
				)
			).deleted,
	};
}
