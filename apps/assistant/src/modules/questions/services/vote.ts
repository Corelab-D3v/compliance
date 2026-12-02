import type {
	AnswerAction,
	Consensus,
} from "@/modules/questions/schemas/index.js";

/** Resposta de um membro que passou pelas garantias do service (as mesmas do modo de um modelo só). */
export type Checked = {
	action: AnswerAction;
	answer: string;
	sources: {
		document: string;
		version: string;
		item: string;
		excerpt: string;
	}[];
	reason: "answered" | "model_abstained";
};

/** O que cada membro deu: resposta aprovada, reprovada pelas garantias (`reason`) ou exceção. */
export type MemberOutcome = { model: string } & (
	| { checked: Checked }
	| { rejected: string }
	| { failed: unknown }
);

/** Assinatura do voto: ação + conjunto de (documento, item) citados. O texto não entra. */
const signature = ({ action, sources }: Checked) =>
	JSON.stringify([
		action,
		[...new Set(sources.map((s) => `${s.document}\u0000${s.item}`))].sort(),
	]);

/**
 * Votação determinística, sem outra chamada de IA. Só vota quem passou pelas garantias.
 * Vence o maior grupo de assinaturas iguais se tiver 2 ou mais votos e nenhum outro empatar com ele;
 * do grupo, a resposta mais longa (empate: a do membro listado primeiro). Sem vencedor: `winner` null.
 */
export function vote(outcomes: MemberOutcome[]): {
	winner: Checked | null;
	consensus: Consensus;
} {
	const groups = new Map<string, Checked[]>();
	for (const o of outcomes)
		if ("checked" in o) {
			const key = signature(o.checked);
			groups.set(key, [...(groups.get(key) ?? []), o.checked]);
		}
	const sizes = [...groups.values()].map((g) => g.length).sort((a, b) => b - a);
	const agreed = sizes[0] ?? 0;
	const best = [...groups.values()].find((g) => g.length === agreed);
	const winner =
		best && agreed >= 2 && sizes[1] !== agreed
			? best.reduce((a, b) => (b.answer.length > a.answer.length ? b : a))
			: null;
	return {
		winner,
		consensus: {
			agreed,
			total: outcomes.length,
			members: outcomes.map((o) => ({
				model: o.model,
				action: "checked" in o ? o.checked.action : null,
				items:
					"checked" in o
						? o.checked.sources.map(({ document, item }) => ({
								document,
								item,
							}))
						: [],
			})),
		},
	};
}
