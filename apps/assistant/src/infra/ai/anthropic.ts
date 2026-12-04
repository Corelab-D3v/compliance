import { AIError, type ChatModel, send } from "./nvidia.js";

type AnthropicOptions = {
	apiKey: string;
	model: string;
	timeoutS: number;
	/** Sem ela, a padrão do modelo (o Sonnet 5.5 recusa com 400 qualquer valor fora do padrão). */
	temperature?: number;
	baseUrl?: string;
	fetchImpl?: typeof fetch;
	retryDelaysMs?: number[];
};

/** A API respondeu, mas o texto não é o JSON pedido (cortado, vazio ou malformado): vale pedir de novo. */
export class AIReplyError extends AIError {}

/** Um pedido à Messages API cuja resposta de texto é um JSON (parseado; a validação fica com quem chama). */
async function messagesJson(
	o: AnthropicOptions,
	system: string,
	content: string | unknown[],
	maxTokens = 8192,
) {
	const base = o.baseUrl ?? "https://api.anthropic.com/v1";
	const res = await send(
		{
			...o,
			vendor: "Anthropic",
			authHeaders: {
				"x-api-key": o.apiKey,
				"anthropic-version": "2023-06-01",
			},
		},
		`${base}/messages`,
		"messages",
		{
			headers: { "content-type": "application/json" },
			body: JSON.stringify({
				model: o.model,
				system,
				messages: [{ role: "user", content }],
				// O raciocínio conta no teto de saída: teto baixo cortaria a resposta
				max_tokens: maxTokens,
				// Pergunta curta sobre trechos já recuperados: pouco raciocínio, menos espera
				output_config: { effort: "low" },
				...(o.temperature !== undefined && { temperature: o.temperature }),
			}),
		},
	);
	let body: {
		stop_reason?: unknown;
		content?: { type?: unknown; text?: unknown }[];
	};
	try {
		body = await res.json();
	} catch (error) {
		throw new AIError("Anthropic answer is not JSON", { cause: error });
	}
	if (body.stop_reason === "max_tokens")
		throw new AIReplyError("Answer truncated by max_tokens");
	if (body.stop_reason === "refusal")
		throw new AIError("Refused by content filter");
	// Blocos de raciocínio (thinking) não são a resposta
	const text = (body.content ?? [])
		.filter((b) => b.type === "text" && typeof b.text === "string")
		.map((b) => b.text)
		.join("")
		.trim();
	// Sem modo JSON nativo sem schema: tira a cerca ```json se o modelo puser
	const json = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
	if (!json) throw new AIReplyError("Empty answer");
	try {
		return JSON.parse(json);
	} catch (error) {
		throw new AIReplyError("Answer is not valid JSON", { cause: error });
	}
}

/**
 * Adaptador da Anthropic (Messages API, fetch puro como o do Gemini) atrás da mesma porta `ChatModel`.
 * Mesmo timeout e novas tentativas em 429/529 (overloaded). A chave vai em `x-api-key`; o corpo de um
 * erro nunca é lido nem logado.
 */
export function anthropicChat(o: AnthropicOptions): ChatModel {
	return {
		model:
			o.temperature === undefined ? o.model : `${o.model}@${o.temperature}`,
		completeJson: (system, user) => messagesJson(o, system, user),
	};
}

/** Arquivo que o modelo lê: PDF vai como bloco `document`, imagem como `image` (base64). */
export type ReadableFile = { mime: string; data: Buffer };

/** Porta da leitura de um arquivo do cliente (extração). Os testes usam um falso. */
export interface DocumentReader {
	readonly model: string;
	readJson(
		system: string,
		file: ReadableFile,
		instruction: string,
	): Promise<unknown>;
}

export function anthropicReader(o: AnthropicOptions): DocumentReader {
	return {
		model: o.model,
		readJson: (system, { mime, data }, instruction) =>
			messagesJson(
				o,
				system,
				[
					{
						type: mime === "application/pdf" ? "document" : "image",
						source: {
							type: "base64",
							media_type: mime,
							data: data.toString("base64"),
						},
					},
					// Documento antes do texto, como a API recomenda
					{ type: "text", text: instruction },
				],
				// Arquivo com muitos valores (extrato) gera JSON longo; o raciocínio também conta no teto
				16384,
			),
	};
}
