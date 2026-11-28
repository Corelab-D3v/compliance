import type { Handoff, Interaction } from "@/infra/db/schema/index.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
} from "@/modules/interactions/schemas/index.js";

export interface IInteractionsRepository {
	/** Grava a interação e, se pedido, o handoff na mesma transação. */
	create(
		data: CreateInteractionBody,
		withHandoff: boolean,
	): Promise<{ interaction: Interaction; handoff: Handoff | null }>;
	findAll(
		query: Required<Pick<ListInteractionsQuery, "page" | "limit">> &
			Pick<ListInteractionsQuery, "action">,
	): Promise<{ rows: Interaction[]; total: number }>;
	findById(id: string): Promise<Interaction | null>;
}
