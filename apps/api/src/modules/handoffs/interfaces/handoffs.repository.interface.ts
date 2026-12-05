import type { Handoff, Interaction } from "@/infra/db/schema/index.js";
import type {
	HandoffKind,
	HandoffKindCounts,
	HandoffStatus,
	UpdateHandoffBody,
} from "@/modules/handoffs/schemas/index.js";

export type HandoffWithInteraction = Omit<Handoff, "interactionId"> & {
	interaction: Interaction;
};

export interface IHandoffsRepository {
	findAll(query: {
		page: number;
		limit: number;
		status?: HandoffStatus;
		kind?: HandoffKind;
		q?: string;
		from?: string;
		to?: string;
	}): Promise<{
		rows: HandoffWithInteraction[];
		total: number;
		/** Mesmos filtros, sem o de kind. */
		byKind: HandoffKindCounts;
	}>;
	findById(id: string): Promise<HandoffWithInteraction | null>;
	/** `by`: uid do admin; vira resolvedBy (autor da resolução e da decisão) quando o status é resolved. */
	update(id: string, data: UpdateHandoffBody, by: string): Promise<boolean>;
}
