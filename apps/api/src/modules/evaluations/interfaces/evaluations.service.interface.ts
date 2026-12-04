import type { EvaluationRow } from "@/infra/db/schema/index.js";
import type {
	CompareOption,
	Comparison,
	CreateEvaluationBody,
	ListEvaluationsQuery,
} from "@/modules/evaluations/schemas/index.js";

export interface IEvaluationsService {
	create(body: CreateEvaluationBody): Promise<EvaluationRow>;
	list(query: ListEvaluationsQuery): Promise<{
		data: EvaluationRow[];
		meta: { total: number; page: number; limit: number; totalPages: number };
	}>;
	latest(): Promise<EvaluationRow>;
	reportUrl(id: string): Promise<string>;
	compare(ids?: string[]): Promise<Comparison>;
	compareOptions(): Promise<CompareOption[]>;
}
