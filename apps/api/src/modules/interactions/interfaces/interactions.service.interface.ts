import type { Interaction } from "@/infra/db/schema/index.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	Metrics,
	MetricsQuery,
	Stats,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

export interface IInteractionsService {
	/** `userId`: uid do ID token repassado pelo assistente; null = anônimo. */
	create(
		data: CreateInteractionBody,
		userId?: string | null,
	): Promise<Interaction & { handoffId: string | null }>;
	list(query: ListInteractionsQuery): Promise<{
		data: Interaction[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	getById(id: string): Promise<Interaction>;
	stats(query: StatsQuery): Promise<Stats>;
	metrics(query: MetricsQuery): Promise<Metrics>;
}
