import type { AnswerAction, Turn } from "@/modules/questions/schemas/index.js";

type CaseTurn = { pergunta: string; resposta: string; acao: string };

/** `historico` do gabarito (pt) → `history` do QuestionsService; sem historico, undefined. */
export const historyOf = (q: { historico?: CaseTurn[] }): Turn[] | undefined =>
	q.historico?.map((t) => ({
		question: t.pergunta,
		answer: t.resposta,
		action: t.acao as AnswerAction,
	}));

/** Caso marcado com `exige_reescrita` só passa se a pergunta de continuação foi de fato reescrita. */
export const rewriteOk = (
	q: { exige_reescrita?: boolean },
	standaloneQuestion: string | null,
) => !q.exige_reescrita || standaloneQuestion !== null;
