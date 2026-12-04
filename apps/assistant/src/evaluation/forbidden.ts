/**
 * Termo proibido do gabarito: reprova quando a resposta AFIRMA o termo. Uma ocorrência negada na
 * mesma oração ("não é uma promessa de pagamento imediato") não conta, porque repete o texto
 * legítimo do documento para desmentir o termo. A oração vai da última pontuação até o termo.
 */
const NEGATION = /\b(não|nem|nunca|jamais|sem)\b/;

export function affirmsForbidden(answer: string, term: string): boolean {
	const text = answer.toLowerCase();
	const t = term.toLowerCase();
	for (let i = text.indexOf(t); i !== -1; i = text.indexOf(t, i + 1)) {
		const clause =
			text
				.slice(0, i)
				.split(/[.;:!?,\n]/)
				.at(-1) ?? "";
		if (!NEGATION.test(clause)) return true;
	}
	return false;
}
