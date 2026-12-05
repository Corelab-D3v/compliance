import type {
	Consensus,
	HandoffKind,
	ModelAction,
} from "@/modules/questions/schemas/index.js";

/** Resposta de um membro que passou pelas garantias do service (as mesmas do modo de um modelo só). */
export type Checked = {
	action: ModelAction;
	answer: string;
	sources: {
		document: string;
		version: string;
		item: string;
		excerpt: string;
	}[];
	/**
	 * `suspicious_file` / `file_review`: o service trocou a ação por causa de um arquivo (instrução
	 * suspeita; adulteração ou ilegível de novo), depois da votação.
	 */
	reason: "answered" | "model_abstained" | "suspicious_file" | "file_review";
	/** Motivo que o modelo sugeriu para o encaminhamento (o service decide por cima). */
	motivo?: HandoffKind;
};

/** O que cada membro deu: resposta aprovada, reprovada pelas garantias (`reason`) ou exceção. */
export type MemberOutcome = { model: string } & (
	| { checked: Checked }
	| { rejected: string }
	| { failed: unknown }
);

type Source = Checked["sources"][number];
const keyOf = (s: Source) => `${s.document}\u0000${s.version}\u0000${s.item}`;
const keysOf = (c: Checked) => new Set(c.sources.map(keyOf));
const common = (a: Checked, b: Checked) => {
	const kb = keysOf(b);
	return [...keysOf(a)].filter((k) => kb.has(k)).length;
};

// O mesmo item do mesmo documento em qualquer versão: o arquivo é "<nome>-v<N>.md" (regulamento-v1.md)
const familyOf = (s: Source) =>
	`${s.document.replace(/-v\d+(?=\.\w+$|$)/, "")}\u0000${s.item}`;
/** Um cita o item numa versão e o outro o mesmo item em outra (7.2 da v1 contra 7.2 da v2). */
const versionConflict = (a: Checked, b: Checked) =>
	a.sources.some((x) =>
		b.sources.some((y) => familyOf(x) === familyOf(y) && keyOf(x) !== keyOf(y)),
	);

/**
 * Duas respostas concordam: mesma ação e, fora da abstenção, pelo menos metade das citações do
 * conjunto menor em comum (|A∩B| / min(|A|,|B|) ≥ 0,5) e nenhum item citado em versões diferentes.
 * Citação de apoio a mais ou a menos não separa; 7.2 da v1 contra 7.2 da v2 separa, mesmo que as
 * duas citem também um item de apoio igual. Abstenção: basta a ação.
 */
export function compatible(a: Checked, b: Checked) {
	if (a.action !== b.action) return false;
	if (a.action === "abster_e_encaminhar") return true;
	const min = Math.min(keysOf(a).size, keysOf(b).size);
	return min > 0 && common(a, b) * 2 >= min && !versionConflict(a, b);
}

/**
 * Votação determinística, sem outra chamada de IA. Só vota quem passou pelas garantias.
 * Grupo = o maior conjunto de membros que concordam DOIS A DOIS (não só com um representante:
 * A~B e B~C com A e C em conflito não viram um grupo de 3). Vence se tiver 2 ou mais votos e
 * nenhum outro grupo do mesmo tamanho. Do grupo, sai a resposta do membro com mais citações em
 * comum com os outros (empate: a mais longa, depois a do membro listado primeiro), citando só os
 * itens que outro membro do grupo também cita (na abstenção, as citações ficam como vieram).
 */
export function vote(outcomes: MemberOutcome[]): {
	winner: Checked | null;
	consensus: Consensus;
} {
	const voters = outcomes.flatMap((o) => ("checked" in o ? [o.checked] : []));
	// Força bruta nos subconjuntos: são poucos membros (3 no padrão, 2^n combinações)
	let best: Checked[][] = [];
	for (let mask = 1; mask < 1 << voters.length; mask++) {
		const group = voters.filter((_, i) => mask & (1 << i));
		const size = best[0]?.length ?? 0;
		if (group.length < size) continue;
		if (
			!group.every((a, i) => group.slice(i + 1).every((b) => compatible(a, b)))
		)
			continue;
		best = group.length > size ? [group] : [...best, group];
	}
	const agreed = best[0]?.length ?? 0;
	const group = agreed >= 2 && best.length === 1 ? best[0] : null;

	let winner: Checked | null = null;
	if (group) {
		const score = (c: Checked) =>
			group.reduce((n, o) => (o === c ? n : n + common(c, o)), 0);
		const pick = group.reduce((a, b) =>
			score(b) > score(a) ||
			(score(b) === score(a) && b.answer.length > a.answer.length)
				? b
				: a,
		);
		const shared = (s: Source) =>
			group.some((o) => o !== pick && keysOf(o).has(keyOf(s)));
		winner =
			pick.action === "abster_e_encaminhar"
				? pick
				: { ...pick, sources: pick.sources.filter(shared) };
	}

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
