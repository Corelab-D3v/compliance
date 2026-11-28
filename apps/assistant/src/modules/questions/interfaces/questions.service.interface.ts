import type { Chunk } from "@/infra/corpus/parse.js";
import type { Answer, AskBody } from "@/modules/questions/schemas/index.js";

export type AnswerWithReason = Answer & {
	/** Por que a resposta saiu assim (log e avaliação; não vai para a pessoa). */
	reason: string;
	referenceDate: string;
};

export interface IQuestionsService {
	ask(body: AskBody): Promise<AnswerWithReason>;
	/** Indexa esta versão do corpus (se ainda não estiver) e passa a responder com ela. */
	reindex(corpus: {
		chunks: Chunk[];
		hash: string;
	}): Promise<{ created: boolean; chunks: number; collection: string }>;
	isIngested(): boolean;
	readonly model: string | null;
}
