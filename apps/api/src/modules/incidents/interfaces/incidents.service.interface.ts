import type { Incident } from "@/infra/db/schema/index.js";
import type { SecurityEventInput } from "@/modules/incidents/interfaces/security-events.repository.interface.js";
import type {
	ListIncidentsQuery,
	UpdateIncidentBody,
} from "@/modules/incidents/schemas/index.js";

/** Completa o incidente em segundo plano (resumo por IA, e-mail). Nunca lança. */
export interface IIncidentEnricher {
	enrich(incident: Incident): Promise<void>;
}

export interface IIncidentsService {
	/** Grava o evento e avalia as regras; nunca lança (chamado fora do caminho da resposta). */
	track(event: SecurityEventInput): Promise<void>;
	/** Apaga os eventos com mais de 7 dias (incidentes ficam); nunca lança. */
	purgeOldEvents(): Promise<void>;
	evaluate(
		ip: string,
		type: SecurityEventInput["type"],
	): Promise<Incident | null>;
	list(query: ListIncidentsQuery): Promise<{
		data: Incident[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	getById(id: string): Promise<Incident>;
	/** `by`: uid do admin, gravado em updatedBy. */
	update(id: string, data: UpdateIncidentBody, by: string): Promise<Incident>;
}
