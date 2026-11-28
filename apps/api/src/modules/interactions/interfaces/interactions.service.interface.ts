import type { Interaction } from "@/infra/db/schema/index.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	Stats,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

export interface IInteractionsService {
	create(
		data: CreateInteractionBody,
	): Promise<Interaction & { handoffId: string | null }>;
	list(query: ListInteractionsQuery): Promise<{
		data: Interaction[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	getById(id: string): Promise<Interaction>;
	stats(query: StatsQuery): Promise<Stats>;
}
