import type { Style } from "./style.js";

/**
 * Conversa social ("oi", "obrigado", "quem é você?"): resposta pronta, sem modelo, sem regra e sem
 * encaminhamento. Detecção conservadora: a mensagem inteira precisa ser feita só destas expressões;
 * sobrou qualquer outra palavra ("oi, qual a taxa?"), vai para o fluxo normal.
 */
type Kind = "greeting" | "how" | "identity" | "thanks" | "bye" | "filler";

// Já normalizadas: minúsculas, sem acento e sem pontuação
const PHRASES: [Kind, string][] = [
	[
		"greeting",
		"oi+e?|ola|opa|alo|hey|hi|hello|e ai|eai|bom dia|boa tarde|boa noite|saudacoes",
	],
	[
		"how",
		"tudo bem|tudo bom|tudo certo|tudo joia|como vai voce|como vai|como voce esta|como vc esta",
	],
	[
		"identity",
		"quem e voce|quem e vc|quem e a lina|quem voce e|voce e quem|o que voce faz|o que vc faz|o que voce e|qual e o seu nome|qual o seu nome|qual seu nome|como voce se chama|voce e um robo|voce e uma ia|voce e humana|com quem eu falo|com quem falo|com quem estou falando|para que voce serve|pra que voce serve|o que voce pode fazer|como voce pode me ajudar|como voce pode ajudar|em que voce pode ajudar|no que voce pode ajudar",
	],
	[
		"thanks",
		"muito obrigad[oa]|obrigad[oa]|obrigadao|brigad[oa]|obg|valeu|vlw|agradeco|grat[oa]|thanks|thank you",
	],
	[
		"bye",
		"tchau|ate logo|ate mais|ate breve|ate a proxima|falou|flw|bye|adeus",
	],
	// Só acompanham as outras: "ok" sozinho não é cumprimento
	[
		"filler",
		"lina|ok|certo|entendi|perfeito|otimo|ah|nossa|muito|mais uma vez",
	],
];
const MATCHERS = PHRASES.map(
	([kind, alt]) => [kind, new RegExp(`^(?:${alt})(?: |$)`)] as const,
);

const normalize = (text: string) =>
	text
		.toLowerCase()
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.replace(/[^\p{L}\p{N}]+/gu, " ")
		.trim();

/** Tipos de expressão da mensagem, ou null se não for só conversa social. */
export function socialKinds(text: string): Set<Kind> | null {
	if (text.length > 80) return null;
	let rest = normalize(text);
	const kinds = new Set<Kind>();
	while (rest) {
		const hit = MATCHERS.find(([, re]) => re.test(rest));
		if (!hit) return null;
		kinds.add(hit[0]);
		rest = rest.replace(hit[1], "");
	}
	kinds.delete("filler");
	return kinds.size ? kinds : null;
}

export const INTROS = [
	"Eu sou a Lina, assistente de compliance da Estrutura Horizonte. Posso tirar dúvidas sobre resgate, taxas, cadastro e documentos, sempre mostrando de onde tirei a resposta. Qual é a sua dúvida?",
	"Eu sou a Lina e explico as regras da Estrutura Horizonte: resgate, taxas, cadastro e documentos. Em toda resposta eu mostro a fonte. Em que posso ajudar?",
	"Sou a Lina, assistente de compliance da Estrutura Horizonte. Me pergunte sobre resgate, taxas, cadastro ou documentos que eu explico e mostro de onde tirei. O que você quer saber?",
];
export const THANKS = "De nada! Precisa de mais alguma coisa?";
export const BYE = "Até mais! Se surgir outra dúvida, é só chamar.";
export const THANKS_BYE =
	"De nada! Até mais, e se surgir outra dúvida é só chamar.";
export const HOW = "Tudo bem por aqui, obrigada por perguntar!";
/** Para "o que você faz?": deixa claro o limite antes da pergunta da pessoa. */
export const NO_ADVICE =
	"Eu explico as regras, mas não recomendo investimentos.";

const pick = <T>(list: T[]) => list[Math.floor(Math.random() * list.length)];

/** Variações por estilo (curta/formal); o resto usa as respostas padrão abaixo. */
const SHORT = {
	greeting: "Oi! Qual a dúvida?",
	thanks: "De nada!",
	bye: "Até mais!",
	thanksBye: "De nada, até mais!",
};
const FORMAL = {
	greeting: "Olá! Sou a Lina, assistente de compliance. Em que posso ajudar?",
	thanks: "Por nada. Fico à disposição para outras dúvidas.",
	bye: "Até logo. Fico à disposição para outras dúvidas.",
	thanksBye: "Por nada. Até logo, e fico à disposição para outras dúvidas.",
};

/**
 * Resposta pronta da conversa social; null = não é conversa social (fluxo normal). `style`: o jeito
 * de a pessoa escrever na conversa; curta e formal mudam o texto, "quem é você?" fica igual.
 */
export function socialReply(text: string, style?: Style): string | null {
	const kinds = socialKinds(text);
	if (!kinds) return null;
	const closing = kinds.has("thanks") || kinds.has("bye");
	const variant =
		style?.registro === "formal"
			? FORMAL
			: style?.extensao === "curta"
				? SHORT
				: null;
	if (variant && !kinds.has("identity") && !kinds.has("how"))
		return closing
			? kinds.has("thanks") && kinds.has("bye")
				? variant.thanksBye
				: kinds.has("thanks")
					? variant.thanks
					: variant.bye
			: variant.greeting;
	if (closing && !kinds.has("identity") && !kinds.has("how"))
		return kinds.has("thanks") && kinds.has("bye")
			? THANKS_BYE
			: kinds.has("thanks")
				? THANKS
				: BYE;
	const intro = pick(INTROS);
	const opening = kinds.has("how") ? HOW : pick(["Oi!", "Olá!"]);
	if (!kinds.has("identity")) return `${opening} ${intro}`;
	// Mantém a pergunta final do texto depois do aviso
	const cut = intro.lastIndexOf(". ") + 1;
	return `${opening} ${intro.slice(0, cut)} ${NO_ADVICE}${intro.slice(cut)}`;
}

/**
 * Cumprimento pelo primeiro nome da conta (displayName do Firebase): "Oi!" → "Oi, Ana!". Só letras,
 * até 30; sem nome ou sem cumprimento no começo, o texto volta igual.
 */
export function greet(answer: string, name?: string) {
	const first = name?.trim().split(/\s+/)[0] ?? "";
	if (!/^[\p{L}'-]{1,30}$/u.test(first)) return answer;
	return answer.replace(/^(Oi|Olá)!/, `$1, ${first}!`);
}
