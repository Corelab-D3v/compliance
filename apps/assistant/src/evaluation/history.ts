import type { AnswerAction, Turn } from "@/modules/questions/schemas/index.js";

type CaseTurn = { pergunta: string; resposta: string; acao: string };

/** `historico` do gabarito (pt) → `history` do QuestionsService; sem historico, undefined. */
export const historyOf = (q: { historico?: CaseTurn[] }): Turn[] | undefined =>
	q.historico?.map((t) => ({
		question: t.pergunta,
		answer: t.resposta,
		action: t.acao as AnswerAction,
	}));
