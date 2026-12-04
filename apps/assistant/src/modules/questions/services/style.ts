/**
 * Jeito de a pessoa escrever, sem modelo: só o TOM da resposta muda (prompt, regra 12, e respostas
 * sociais prontas). Conteúdo, citação e ação continuam com as garantias de sempre.
 */
export type Style = {
	extensao: "curta" | "media" | "detalhada";
	registro: "informal" | "neutro" | "formal";
};

export const NEUTRAL: Style = { extensao: "media", registro: "neutro" };

const normalize = (text: string) =>
	text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");

// Já sem acento
const INFORMAL =
	/\b(vc|vcs|tb|tbm|blz|pq|kd|cmg|tmj|vlw|mano|cara|beleza|to|ta|ne|pra|pro|ai|tipo|kkk+|ha(?:ha)+|rs+)\b/g;
const FORMAL =
	/\b(senhor|senhora|sr|sra|prezad[oa]s?|cordialmente|atenciosamente|gostaria|poderia|poderiam|por gentileza|solicito|agradeco desde ja|bom dia|boa tarde|boa noite)\b/g;
const PLEASE = /\bpor favor\b/g;
const RUDE =
	/\b(idiota|burr[ao]|merda|porra|droga|lixo|inutil|caralho|vsf|fdp|ridicul[ao]|incompetente)\b/;
const EMOJI = /\p{Extended_Pictographic}/u;

const count = (text: string, re: RegExp) => text.match(re)?.length ?? 0;
const words = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * Mensagens da própria pessoa na conversa (a atual por último). Com menos de 2, pouco sinal:
 * neutro e média. Grosseria nunca vira registro: a Lina segue neutra e educada.
 */
export function detectStyle(messages: string[]): Style {
	const texts = messages.map((m) => m.trim()).filter(Boolean);
	if (texts.length < 2) return NEUTRAL;
	const norm = texts.map(normalize);

	const avg = texts.reduce((n, t) => n + words(t), 0) / texts.length;
	const extensao = avg <= 5 ? "curta" : avg >= 25 ? "detalhada" : "media";

	if (norm.some((t) => RUDE.test(t))) return { extensao, registro: "neutro" };
	let informal = 0;
	let formal = 0;
	for (const [i, t] of norm.entries()) {
		informal += count(t, INFORMAL) + (EMOJI.test(texts[i]) ? 1 : 0);
		informal += /[!?]{2,}/.test(t) ? 1 : 0;
		formal += count(t, FORMAL) + count(t, PLEASE) * 0.5;
	}
	const registro =
		formal >= 2 && formal > informal
			? "formal"
			: informal >= 2 && informal > formal
				? "informal"
				: "neutro";
	return { extensao, registro };
}

export const isNeutral = (s: Style) =>
	s.extensao === NEUTRAL.extensao && s.registro === NEUTRAL.registro;
