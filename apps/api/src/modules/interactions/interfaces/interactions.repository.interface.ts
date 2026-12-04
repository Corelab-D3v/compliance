import type { Handoff, Interaction } from "@/infra/db/schema/index.js";
import type {
	AnswerAction,
	CreateInteractionBody,
	ListInteractionsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

export interface IInteractionsRepository {
	/** Grava a interação e, se pedido, o handoff na mesma transação. */
	create(
		data: CreateInteractionBody & { userId: string | null },
		withHandoff: boolean,
	): Promise<{ interaction: Interaction; handoff: Handoff | null }>;
	findAll(
		query: Required<Pick<ListInteractionsQuery, "page" | "limit">> &
			Pick<ListInteractionsQuery, "action" | "q">,
	): Promise<{ rows: Interaction[]; total: number }>;
	findById(id: string): Promise<Interaction | null>;
	countByAction(
		range: StatsQuery,
	): Promise<Partial<Record<AnswerAction, number>>>;
	/** Estado atual da fila (sem filtro de data). */
	countHandoffsByStatus(): Promise<Partial<Record<Handoff["status"], number>>>;
}
