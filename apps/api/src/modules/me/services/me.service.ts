import { AppError } from "@/core/errors/index.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IMeRepository } from "@/modules/me/interfaces/me.repository.interface.js";
import type { IMeService } from "@/modules/me/interfaces/me.service.interface.js";

/** Direitos do titular (LGPD): acesso (export) e exclusão. A API só guarda o uid; o e-mail fica no Firebase. */
export class MeService implements IMeService {
	private repo: IMeRepository;
	private storage: IStorage | null;
	constructor({
		meRepository,
		storage,
	}: {
		meRepository: IMeRepository;
		storage: IStorage | null;
	}) {
		this.repo = meRepository;
		this.storage = storage;
	}

	async exportData(uid: string) {
		return {
			uid,
			exportedAt: new Date(),
			...(await this.repo.exportData(uid)),
		};
	}

	async deleteAll(uid: string) {
		const files = await this.repo.filesOf(uid);
		// R2 primeiro: se falhar, nada sai do banco e a pessoa pode repetir (apagar no R2 é idempotente)
		if (files.length) {
			if (!this.storage)
				throw new AppError(
					"Armazenamento (R2) não configurado",
					503,
					"STORAGE_UNAVAILABLE",
				);
			try {
				for (const f of files) await this.storage.delete(f.r2Key);
			} catch {
				throw new AppError(
					"Não consegui apagar os arquivos agora. Tente de novo.",
					503,
					"STORAGE_UNAVAILABLE",
				);
			}
		}
		const { interactions } = await this.repo.deleteAll(
			uid,
			files.map((f) => f.id),
		);
		return { interactions, files: files.length };
	}
}
