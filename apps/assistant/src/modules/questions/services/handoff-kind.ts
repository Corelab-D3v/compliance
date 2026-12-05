import type { ClientFile } from "@/modules/extractions/schemas/index.js";
import type {
	AnswerAction,
	HandoffKind,
} from "@/modules/questions/schemas/index.js";
import { needsHumanReview } from "./prompt.js";

/**
 * Motivo do encaminhamento: o modelo sugere, o código decide. Só existe em abster_e_encaminhar.
 * Arquivo com alerta (instrução suspeita, adulteração, ilegível de novo) força alerta_arquivo,
 * mesmo em encaminhamento do código (sem trecho, falha de IA). dossie_completo e divergencia só
 * valem com arquivo lido na conversa; alerta_arquivo só com arquivo. O resto vira sem_regra.
 */
export function handoffKindOf(
	action: AnswerAction,
	files: ClientFile[],
	suggested?: HandoffKind,
): HandoffKind | undefined {
	if (action !== "abster_e_encaminhar") return undefined;
	if (needsHumanReview(files)) return "alerta_arquivo";
	const read = files.some((f) => f.status === "lido" && f.data);
	switch (suggested) {
		case "depende_documento":
			return suggested;
		case "dossie_completo":
		case "divergencia":
			return read ? suggested : "sem_regra";
		case "alerta_arquivo":
			return files.length > 0 ? suggested : "sem_regra";
		default:
			return "sem_regra";
	}
}
