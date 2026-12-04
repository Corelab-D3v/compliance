import { AppError } from "@/core/errors/index.js";
import type { IClientMemory } from "@/infra/assistant/client-memory.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IMeRepository } from "@/modules/me/interfaces/me.repository.interface.js";
import type { IMeService } from "@/modules/me/interfaces/me.service.interface.js";

/** Direitos do titular (LGPD): acesso (export) e exclusão. A API só guarda o uid; o e-mail fica no Firebase. */
export class MeService implements IMeService {
	private repo: IMeRepository;
	private storage: IStorage | null;
	private clientMemory: IClientMemory;
	constructor({
		meRepository,
		storage,
		clientMemory,
	}: {
		meRepository: IMeRepository;
		storage: IStorage | null;
		clientMemory: IClientMemory;
	}) {
		this.repo = meRepository;
		this.storage = storage;
		this.clientMemory = clientMemory;
	}

	async exportData(uid: string) {
		const memory = await this.memory(uid);
		return {
			uid,
			exportedAt: new Date(),
			...(await this.repo.exportData(uid)),
			memoryEnabled: memory.enabled,
			memories: memory.items,
		};
	}

	/** Desligada não lista: o assistente só grava com o consentimento ligado, e desligar apaga tudo. */
	async memory(uid: string) {
		const enabled = await this.repo.memoryEnabled(uid);
		return {
			enabled,
			items: enabled ? await this.clientMemory.list(uid) : [],
		};
	}

	async setMemory(uid: string, enabled: boolean) {
		// Apaga no assistente antes: se falhar, segue ligado e a pessoa repete
		if (!enabled) await this.clientMemory.deleteAll(uid);
		await this.repo.setMemoryEnabled(uid, enabled);
		return { enabled };
	}

	async deleteMemories(uid: string) {
		return { deleted: await this.clientMemory.deleteAll(uid) };
	}

	async deleteMemory(uid: string, id: string) {
		return { deleted: await this.clientMemory.deleteOne(uid, id) };
	}

	async memoryConsent(uid: string) {
		return { enabled: await this.repo.memoryEnabled(uid) };
	}

	async deleteAll(uid: string) {
		// Memórias primeiro, sempre (uma gravação pode ter chegado depois do desligar; apagar é idempotente):
		// assistente fora → 503 sem apagar nada
		const memories = await this.clientMemory.deleteAll(uid);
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
		return { interactions, files: files.length, memories };
	}
}
