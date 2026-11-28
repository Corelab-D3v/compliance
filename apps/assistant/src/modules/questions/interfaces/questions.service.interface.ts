import type { Answer, AskBody } from "@/modules/questions/schemas/index.js";

export type AnswerWithReason = Answer & {
	/** Por que a resposta saiu assim (log e avaliação; não vai para a pessoa). */
	reason: string;
	referenceDate: string;
};

export interface IQuestionsService {
	ask(body: AskBody): Promise<AnswerWithReason>;
	/** Indexa o corpus se esta versão ainda não estiver no banco vetorial. */
	ingest(): Promise<{ created: boolean; chunks: number }>;
	isIngested(): boolean;
	readonly model: string | null;
}
