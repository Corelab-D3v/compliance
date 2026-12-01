import type { MeDeleted, MeExport } from "@/modules/me/schemas/index.js";

export interface IMeService {
	exportData(uid: string): Promise<MeExport>;
	/** Idempotente. R2 falhou → 503 antes de tocar no banco. */
	deleteAll(uid: string): Promise<MeDeleted>;
}
