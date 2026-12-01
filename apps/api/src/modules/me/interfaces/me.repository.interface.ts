import type { MeExport } from "@/modules/me/schemas/index.js";

export interface IMeRepository {
	/** Interações do uid, encaminhamentos delas e arquivos das conversas/encaminhamentos dele. */
	exportData(uid: string): Promise<Omit<MeExport, "uid" | "exportedAt">>;
	/** Arquivos que saem junto com os dados do uid (conversas dele e encaminhamentos das perguntas dele). */
	filesOf(uid: string): Promise<{ id: string; r2Key: string }[]>;
	/** Apaga as linhas dos arquivos (já fora do R2) e as interações do uid (encaminhamentos em cascata). */
	deleteAll(uid: string, fileIds: string[]): Promise<{ interactions: number }>;
}
