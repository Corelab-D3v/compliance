import { AIError, type ChatModel, send } from "./nvidia.js";

/**
 * Adaptador do Gemini (API REST `generateContent`, fetch puro) atrás da mesma porta `ChatModel`.
 * Mesmo timeout e nova tentativa em 429/503 do adaptador da NVIDIA. A chave vai no header
 * `x-goog-api-key`, nunca na URL; o corpo de um erro nunca é lido nem logado.
 */
export function geminiChat(o: {
	apiKey: string;
	model: string;
	timeoutS: number;
	/** Sem ela, a padrão do modelo (o Gemini 3 pede para não baixar). */
	temperature?: number;
	baseUrl?: string;
	fetchImpl?: typeof fetch;
	retryDelaysMs?: number[];
}): ChatModel {
	const base = o.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta";
	const route = `/models/${encodeURIComponent(o.model)}:generateContent`;
	return {
		model:
			o.temperature === undefined ? o.model : `${o.model}@${o.temperature}`,
		async completeJson(system, user) {
			const res = await send(
				{ ...o, vendor: "Gemini", authHeaders: { "x-goog-api-key": o.apiKey } },
				`${base}${route}`,
				"generateContent",
				{
					headers: { "content-type": "application/json" },
					body: JSON.stringify({
						systemInstruction: { parts: [{ text: system }] },
						contents: [{ role: "user", parts: [{ text: user }] }],
						generationConfig: {
							responseMimeType: "application/json",
							// O raciocínio conta no teto de saída: teto baixo cortaria a resposta (MAX_TOKENS)
							maxOutputTokens: 8192,
							...(o.temperature !== undefined && {
								temperature: o.temperature,
							}),
						},
					}),
				},
			);
			let body: {
				promptFeedback?: { blockReason?: unknown };
				candidates?: {
					finishReason?: unknown;
					content?: { parts?: { text?: unknown; thought?: unknown }[] };
				}[];
			};
			try {
				body = await res.json();
			} catch (error) {
				throw new AIError("Gemini answer is not JSON", { cause: error });
			}
			if (body.promptFeedback?.blockReason)
				throw new AIError("Refused by content filter");
			const candidate = body.candidates?.[0];
			if (candidate?.finishReason === "MAX_TOKENS")
				throw new AIError("Answer truncated by max_tokens");
			if (candidate?.finishReason && candidate.finishReason !== "STOP")
				throw new AIError(`Gemini stopped: ${String(candidate.finishReason)}`);
			// Partes de raciocínio (thought) não são a resposta
			const content = (candidate?.content?.parts ?? [])
				.filter((p) => !p.thought && typeof p.text === "string")
				.map((p) => p.text)
				.join("");
			if (!content.trim()) throw new AIError("Empty answer");
			try {
				return JSON.parse(content);
			} catch (error) {
				throw new AIError("Answer is not valid JSON", { cause: error });
			}
		},
	};
}
