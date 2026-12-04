import type { PersonalData } from "@/modules/faq-drafts/schemas/index.js";

// shortcut: regex simples (o óbvio: CPF, e-mail, telefone, nome depois de "cliente/Sr./Sra."); nome solto no meio do texto passa. Trocar por um detector de PII se o FAQ começar a receber texto livre de clientes.
const RULES: { kind: PersonalData["kind"]; re: RegExp }[] = [
	{ kind: "cpf", re: /\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g },
	{ kind: "e-mail", re: /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g },
	{
		kind: "telefone",
		re: /(?:\(\d{2}\)\s?|\b\d{2}\s)?\b9?\d{4}-\d{4}\b/g,
	},
	{
		kind: "nome",
		re: /(?<![\p{L}])(?:[Cc]liente|[Ii]nvestidora?|[Ss]r\.?|[Ss]ra\.?|[Ss]enhora?|[Dd]ona)\s+\p{Lu}\p{Ll}+(?:\s+(?:d[aeo]s?\s+)?\p{Lu}\p{Ll}+)*/gu,
	},
];

/** Dado pessoal óbvio num rascunho do FAQ (o FAQ é público: nada de cliente identificável). */
export function findPersonalData(...texts: string[]): PersonalData[] {
	const text = texts.join("\n");
	const found = RULES.flatMap(({ kind, re }) =>
		[...text.matchAll(re)].map((m) => ({ kind, match: m[0].trim() })),
	);
	// CPF sem pontos também casa com telefone: fica só o primeiro rótulo de cada trecho
	const seen = new Set<string>();
	return found.filter((f) => !seen.has(f.match) && seen.add(f.match));
}
