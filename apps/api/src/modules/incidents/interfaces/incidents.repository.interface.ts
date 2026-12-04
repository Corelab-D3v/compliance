import type {
	Incident,
	IncidentStatus,
	NewIncident,
} from "@/infra/db/schema/index.js";

export interface IIncidentsRepository {
	/** Cria o incidente, a menos que já exista um da mesma regra e IP desde `since` (então devolve null). */
	createIfNoRecent(row: NewIncident, since: Date): Promise<Incident | null>;
	findAll(query: {
		page: number;
		limit: number;
		status?: IncidentStatus;
		q?: string;
		from?: string;
		to?: string;
	}): Promise<{ rows: Incident[]; total: number }>;
	findById(id: string): Promise<Incident | null>;
	updateStatus(
		id: string,
		status: IncidentStatus,
		by: string,
	): Promise<Incident | null>;
	/** Resumo da IA e envio do e-mail, gravados pelo enricher. */
	update(
		id: string,
		patch: Partial<
			Pick<
				NewIncident,
				| "summary"
				| "whereToLook"
				| "immediateAction"
				| "aiGenerated"
				| "emailedAt"
			>
		>,
	): Promise<Incident | null>;
}
