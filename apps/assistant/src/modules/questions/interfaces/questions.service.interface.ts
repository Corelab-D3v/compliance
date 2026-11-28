import type { Chunk } from "@/infra/corpus/parse.js";
import type { CorpusSnapshot } from "@/infra/corpus/source.js";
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
	/** Busca o corpus na fila de reindexação, logo antes de indexar (a fonte devolve o estado atual). */
	reindexFrom(source: () => Promise<CorpusSnapshot>): Promise<{
		created: boolean;
		chunks: number;
		collection: string;
		origin: CorpusSnapshot["origin"];
	}>;
	isIngested(): boolean;
	readonly model: string | null;
}
