import type { HandoffWithInteraction } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";
import type {
	HandoffKindCounts,
	ListHandoffsQuery,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";

export interface IHandoffsService {
	list(query: ListHandoffsQuery): Promise<{
		data: HandoffWithInteraction[];
		meta: { total: number; page: number; limit: number; totalPages: number };
		byKind: HandoffKindCounts;
	}>;
	getById(id: string): Promise<HandoffWithInteraction>;
	update(
		id: string,
		data: UpdateHandoffBody,
		by: string,
	): Promise<HandoffWithInteraction>;
}
