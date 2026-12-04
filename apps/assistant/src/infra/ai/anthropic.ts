import { AIError, type ChatModel, send } from "./nvidia.js";

/**
 * Adaptador da Anthropic (Messages API, fetch puro como o do Gemini) atrás da mesma porta `ChatModel`.
 * Mesmo timeout e novas tentativas em 429/529 (overloaded). A chave vai em `x-api-key`; o corpo de um
 * erro nunca é lido nem logado.
 */
export function anthropicChat(o: {
	apiKey: string;
	model: string;
	timeoutS: number;
	/** Sem ela, a padrão do modelo (o Sonnet 5.5 recusa com 400 qualquer valor fora do padrão). */
	temperature?: number;
	baseUrl?: string;
	fetchImpl?: typeof fetch;
	retryDelaysMs?: number[];
}): ChatModel {
	const base = o.baseUrl ?? "https://api.anthropic.com/v1";
	return {
		model:
			o.temperature === undefined ? o.model : `${o.model}@${o.temperature}`,
		async completeJson(system, user) {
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
						messages: [{ role: "user", content: user }],
						// O raciocínio conta no teto de saída: teto baixo cortaria a resposta
						max_tokens: 8192,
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
				throw new AIError("Answer truncated by max_tokens");
			if (body.stop_reason === "refusal")
				throw new AIError("Refused by content filter");
			// Blocos de raciocínio (thinking) não são a resposta
			const text = (body.content ?? [])
				.filter((b) => b.type === "text" && typeof b.text === "string")
				.map((b) => b.text)
				.join("")
				.trim();
			// Sem modo JSON nativo sem schema: tira a cerca ```json se o modelo puser
			const content = text
				.replace(/^```(?:json)?\s*/i, "")
				.replace(/\s*```$/, "");
			if (!content) throw new AIError("Empty answer");
			try {
				return JSON.parse(content);
			} catch (error) {
				throw new AIError("Answer is not valid JSON", { cause: error });
			}
		},
	};
}
