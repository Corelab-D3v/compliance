import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { IDocumentsRepository } from "@/modules/documents/interfaces/documents.repository.interface.js";
import type { IDocumentsService } from "@/modules/documents/interfaces/documents.service.interface.js";

/**
 * Primeira subida: com a tabela vazia, sobe os documentos do kit em ordem de nome
 * (regulamento-v1 antes da v2, para a v2 encerrar a v1). Com documentos, não faz nada.
 */
export async function seedDocuments(o: {
	dir: string;
	service: Pick<IDocumentsService, "upload">;
	repo: Pick<IDocumentsRepository, "findAll">;
	logger: { info: (obj: object, msg: string) => void };
}): Promise<number> {
	const { total } = await o.repo.findAll({ page: 1, limit: 1 });
	if (total > 0) return 0;
	const files = (await readdir(o.dir)).filter((f) => f.endsWith(".md")).sort();
	for (const filename of files) {
		const buffer = await readFile(path.join(o.dir, filename));
		await o.service.upload({ filename, buffer, ip: null });
	}
	o.logger.info({ files: files.length }, "documentos do kit carregados");
	return files.length;
}
