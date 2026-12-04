import type { Handoff, Interaction } from "@/infra/db/schema/index.js";
import type {
	AnswerAction,
	CreateInteractionBody,
	ListInteractionsQuery,
	MetricsQuery,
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
			Pick<ListInteractionsQuery, "action" | "q" | "from" | "to">,
	): Promise<{ rows: Interaction[]; total: number }>;
	findById(id: string): Promise<Interaction | null>;
	countByAction(
		range: StatsQuery,
	): Promise<Partial<Record<AnswerAction, number>>>;
	/** Agregados do período (dias em São Paulo): baldes só onde houve interação, percentis e as perguntas encaminhadas mais recentes. */
	metrics(
		query: Required<Pick<MetricsQuery, "from" | "to">> &
			Pick<MetricsQuery, "bucket">,
	): Promise<{
		buckets: ({ start: string; latencyP50: number | null } & Record<
			AnswerAction,
			number
		>)[];
		latency: { p50: number | null; p90: number | null };
		models: { model: string | null; count: number }[];
		handoffQuestions: string[];
	}>;
	/** Estado atual da fila (sem filtro de data). */
	countHandoffsByStatus(): Promise<Partial<Record<Handoff["status"], number>>>;
}
