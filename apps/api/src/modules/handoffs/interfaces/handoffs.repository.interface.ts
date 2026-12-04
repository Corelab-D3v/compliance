import type { Handoff, Interaction } from "@/infra/db/schema/index.js";
import type {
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
		q?: string;
		from?: string;
		to?: string;
	}): Promise<{ rows: HandoffWithInteraction[]; total: number }>;
	findById(id: string): Promise<HandoffWithInteraction | null>;
	/** `by`: uid do admin; vira resolvedBy quando o status é resolved. */
	update(id: string, data: UpdateHandoffBody, by: string): Promise<boolean>;
}
