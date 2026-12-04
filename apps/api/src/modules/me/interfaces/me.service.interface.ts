import type {
	MeDeleted,
	MeExport,
	MeMemory,
} from "@/modules/me/schemas/index.js";

export interface IMeService {
	exportData(uid: string): Promise<MeExport>;
	/** Idempotente. Assistente (memórias) ou R2 falhou → 503 antes de tocar no banco. */
	deleteAll(uid: string): Promise<MeDeleted>;
	memory(uid: string): Promise<MeMemory>;
	/** Desligar apaga todas as memórias antes (assistente fora → 503, continua ligado). */
	setMemory(uid: string, enabled: boolean): Promise<{ enabled: boolean }>;
	deleteMemories(uid: string): Promise<{ deleted: number }>;
	deleteMemory(uid: string, id: string): Promise<{ deleted: number }>;
	/** Para o assistente (chave interna): ler ou gravar memória só com consentimento. */
	memoryConsent(uid: string): Promise<{ enabled: boolean }>;
}
