import type {
	EvaluationRow,
	NewEvaluationRow,
} from "@/infra/db/schema/index.js";

export interface IEvaluationsRepository {
	create(row: NewEvaluationRow): Promise<EvaluationRow>;
	findAll(q: {
		page: number;
		limit: number;
	}): Promise<{ rows: EvaluationRow[]; total: number }>;
	findLatest(): Promise<EvaluationRow | null>;
	findById(id: string): Promise<EvaluationRow | null>;
	findByIds(ids: string[]): Promise<EvaluationRow[]>;
}
