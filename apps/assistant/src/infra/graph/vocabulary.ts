// Vocabulário do grafo: normalização e as listas fechadas do domínio (conceitos e nomes de
// documentos). Tudo determinístico: a mesma função lê o corpus na construção e a pergunta na busca.

/** Singular simples do português, só para casar "taxas" com "taxa" e "comunicações" com "comunicação". */
const singular = (w: string) => {
	if (w.length <= 3 || /\d/.test(w)) return w;
	if (/(oes|aes)$/.test(w)) return `${w.slice(0, -3)}ao`;
	if (w.length > 4 && w.endsWith("is")) return `${w.slice(0, -2)}l`;
	if (w.endsWith("ns")) return `${w.slice(0, -2)}m`;
	if (/[rz]es$/.test(w)) return w.slice(0, -2);
	if (w.endsWith("s") && !w.endsWith("ss")) return w.slice(0, -1);
	return w;
};

/** Minúsculas, sem acento, no singular. Números de item ("7.2") ficam inteiros. */
export const tokens = (text: string) =>
	(
		text
			.toLowerCase()
			.normalize("NFD")
			.replace(/\p{Diacritic}/gu, "")
			.match(/\d+(?:\.\d+)+|[a-z0-9]+/g) ?? []
	).map(singular);

/** Termo da lista: frase normalizada; palavra com "*" casa pelo prefixo. */
const compile = (term: string) =>
	term.split(" ").map((w) => (w.endsWith("*") ? w : singular(w)));

/** Posições em que a frase começa na lista de tokens. */
export const findPhrase = (words: string[], phrase: string[]) => {
	const at: number[] = [];
	for (let i = 0; i + phrase.length <= words.length; i++)
		if (
			phrase.every((p, j) =>
				p.endsWith("*")
					? words[i + j].startsWith(p.slice(0, -1))
					: words[i + j] === p,
			)
		)
			at.push(i);
	return at;
};

/**
 * Conceitos do domínio, tirados dos títulos dos itens e dos termos do corpus. Alguns termos são só
 * sinônimos do lado da pergunta ("quanto tempo", "antigo", "recebo"), vindos do uso comum e das
 * perguntas de desenvolvimento do gabarito; nunca das de holdout. Um conceito sem termo no corpus
 * simplesmente não vira nó.
 */
export const CONCEPTS: Record<string, string[]> = {
	resgate: ["resgat*", "sacar", "saque"],
	taxa: ["taxa", "cust*", "cobr*", "tarifa"],
	aquisicao: ["aquisic*", "adquir*", "compr*"],
	aporte: ["aport*", "aplicar", "valor minimo"],
	cadastro: ["cadastr*", "ficha"],
	endereco: ["endereco", "comprovante"],
	pendencia: ["pendencia", "complementac*", "falt*"],
	"origem dos recursos": ["origem"],
	identidade: ["identidade", "valid*"],
	divergencia: ["divergen*", "diferente", "nao batem"],
	"revisao humana": [
		"revisao humana",
		"humano",
		"pessoa da equipe",
		"encaminh*",
	],
	resposta: ["respost*", "respond*"],
	"perfil do investidor": [
		"perfil",
		"questionario",
		"conservador",
		"moderado",
		"arrojado",
		"ponto",
	],
	adequacao: ["adequac*", "inadequac*", "alerta"],
	risco: ["risco"],
	perda: ["perda", "cair", "caira", "queda", "menos do que", "menor que"],
	rentabilidade: [
		"rentabilidade",
		"ganho",
		"lucro",
		"promessa",
		"promet*",
		"garant*",
	],
	liquidacao: ["liquidac*", "dinheiro", "pagamento", "recebo"],
	prazo: ["prazo", "dia", "quanto tempo", "quando", "a partir de"],
	cambio: [
		"cambio",
		"cotacao",
		"dolar",
		"conversao",
		"convert*",
		"spread",
		"moeda",
	],
	imposto: ["imposto", "tribut*"],
	extrato: ["extrato", "segunda via"],
	transferencia: ["transfer*"],
	canal: ["canal", "chat", "mail", "email"],
	seguranca: ["senha", "codigo de acesso", "seguranca"],
	reclamacao: ["reclamac*", "protocolo"],
	prioridade: ["prevalec*", "prioridade", "conflit*"],
	// Também ganha TRATA_DE todo item que altera a versão anterior (ver build.ts)
	versao: ["versao", "vigen*", "antig*", "substitu*", "alterac*", "altera"],
	encerramento: ["encerra*"],
	assinatura: ["assin*"],
	cota: ["cota"],
	"menor de idade": [
		"menor de idade",
		"menos de 18",
		"18 ano",
		"represent*",
		"responsavel legal",
		"tutela",
		"filh*",
		"crianca",
		"dependente",
	],
};

const COMPILED = Object.entries(CONCEPTS).map(
	([id, terms]) => [id, terms.map(compile)] as const,
);

/** Conceitos citados num texto já tokenizado. */
export const conceptsIn = (words: string[]) =>
	COMPILED.filter(([, terms]) =>
		terms.some((t) => findPhrase(words, t).length > 0),
	).map(([id]) => id);

/** Chave do documento: o título normalizado, sem "da Estrutura Horizonte" nem "FICTÍCIO". */
export const documentKey = (title: string) =>
	tokens(title)
		.join(" ")
		.replace(/ ficticio$/, "")
		.replace(/ (da|de|do) estrutura horizonte$/, "");

/**
 * Como o corpus se refere a cada documento quando não usa o título inteiro ("a FAQ",
 * "política KYC"). O título de cada documento também vale como nome (ver namesIn).
 */
const DOCUMENT_ALIASES: Record<string, string> = {
	faq: "pergunta frequente",
	"politica kyc": "politica de documento de teste",
	"politica de comunicacao": "politica de comunicacao e canal de atendimento",
	"termo de risco": "termo de ciencia de risco",
};

/** Nomes de documento (título ou apelido) → chave. `keys`: chaves dos documentos do corpus. */
export const documentNames = (keys: Iterable<string>) => {
	const names = new Map<string, string>();
	for (const key of keys) names.set(key, key);
	// Apelido de documento que não está neste corpus não vira nome (nem aresta para nó inexistente)
	for (const [alias, key] of Object.entries(DOCUMENT_ALIASES))
		if (names.has(key)) names.set(alias, key);
	return [...names].map(
		([name, key]) => ({ words: name.split(" "), key }) as const,
	);
};

export type DocumentNames = ReturnType<typeof documentNames>;

/** Documentos citados no texto, com a posição (primeiro e último token) de cada citação. */
export const namesIn = (words: string[], names: DocumentNames) =>
	names.flatMap(({ words: name, key }) =>
		findPhrase(words, name).map((start) => ({
			key,
			start,
			end: start + name.length - 1,
		})),
	);
