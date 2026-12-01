/**
 * Portas para os modelos (embeddings, chat e voz) e o adaptador para os modelos abertos da
 * NVIDIA (endpoint compatível com OpenAI de build.nvidia.com), por fetch puro.
 * A porta existe porque a NVIDIA descontinua modelos com frequência e os testes usam fakes.
 * Nunca lê nem loga o corpo de um erro (pode ecoar a requisição e a chave).
 */
export type EmbedKind = "query" | "passage";

export interface Embedder {
	readonly model: string;
	embed(texts: string[], kind: EmbedKind): Promise<number[][]>;
}

export interface ChatModel {
	readonly model: string;
	/** Devolve o JSON da resposta já parseado (a validação do formato fica com quem chama). */
	completeJson(system: string, user: string): Promise<unknown>;
}

/** Lê em voz alta um texto que o próprio sistema produziu (nunca texto vindo do navegador). */
export interface SpeechModel {
	readonly voice: string;
	/** WAV PCM mono. */
	synthesize(text: string): Promise<Buffer>;
}

export class AIError extends Error {}
/** Cota esgotada: o 429 continuou depois das novas tentativas. É sistema ocupado, não dúvida sem regra. */
export class AIBusyError extends AIError {}

type NvidiaOptions = {
	apiKey: string;
	baseUrl: string;
	timeoutS: number;
	fetchImpl?: typeof fetch;
	/** Esperas antes de repetir depois de um 429 (uma tentativa a mais por item). */
	retryDelaysMs?: number[];
};

// A cota gratuita da NVIDIA limita por minuto: um pico curto passa esperando um pouco
const RETRY_DELAYS_MS = [1000, 3000];
const MAX_RETRY_AFTER_MS = 4000;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espera do Retry-After (segundos), com teto, ou a padrão. */
function retryWait(res: Response, fallbackMs: number) {
	const s = Number(res.headers.get("retry-after"));
	return Number.isFinite(s) && s > 0
		? Math.min(s * 1000, MAX_RETRY_AFTER_MS)
		: fallbackMs;
}

/** Uma chamada com timeout e nova tentativa em 429. `label` vai na mensagem de erro, nunca o corpo. */
async function send(
	o: Omit<NvidiaOptions, "baseUrl">,
	url: string,
	label: string,
	init: { headers?: Record<string, string>; body: BodyInit },
) {
	const delays = o.retryDelaysMs ?? RETRY_DELAYS_MS;
	let res: Response;
	for (let attempt = 0; ; attempt++) {
		try {
			res = await (o.fetchImpl ?? fetch)(url, {
				method: "POST",
				headers: { authorization: `Bearer ${o.apiKey}`, ...init.headers },
				body: init.body,
				signal: AbortSignal.timeout(o.timeoutS * 1000),
			});
		} catch (error) {
			throw new AIError(`NVIDIA ${label} request failed`, { cause: error });
		}
		if (res.status !== 429 || attempt >= delays.length) break;
		await sleep(retryWait(res, delays[attempt]));
	}
	if (res.status === 429) throw new AIBusyError(`NVIDIA ${label} answered 429`);
	if (!res.ok) throw new AIError(`NVIDIA ${label} answered ${res.status}`);
	return res;
}

async function post(o: NvidiaOptions, route: string, body: unknown) {
	const res = await send(o, `${o.baseUrl}${route}`, route, {
		headers: { "content-type": "application/json" },
		body: JSON.stringify(body),
	});
	try {
		return (await res.json()) as Record<string, unknown>;
	} catch (error) {
		throw new AIError(`NVIDIA ${route} answer is not JSON`, { cause: error });
	}
}

export function nvidiaEmbedder(o: NvidiaOptions & { model: string }): Embedder {
	return {
		model: o.model,
		async embed(texts, kind) {
			const body = (await post(o, "/embeddings", {
				model: o.model,
				input: texts,
				input_type: kind,
				encoding_format: "float",
			})) as { data?: { index: number; embedding: number[] }[] };
			if (!body.data || body.data.length !== texts.length)
				throw new AIError("NVIDIA embeddings: unexpected answer");
			return body.data
				.toSorted((a, b) => a.index - b.index)
				.map((d) => d.embedding);
		},
	};
}

export function nvidiaChat(o: NvidiaOptions & { model: string }): ChatModel {
	return {
		model: o.model,
		async completeJson(system, user) {
			const body = (await post(o, "/chat/completions", {
				model: o.model,
				messages: [
					{ role: "system", content: system },
					{ role: "user", content: user },
				],
				temperature: 0,
				max_tokens: 2048,
				reasoning_effort: "low",
				// json_object, não json_schema: o modo por schema da NVIDIA corta strings em 256 caracteres
				response_format: { type: "json_object" },
			})) as {
				choices?: {
					message?: { content?: unknown };
					finish_reason?: unknown;
				}[];
			};
			const choice = body.choices?.[0];
			if (choice?.finish_reason === "length")
				throw new AIError("Answer truncated by max_tokens");
			if (choice?.finish_reason === "content_filter")
				throw new AIError("Refused by content filter");
			const content = choice?.message?.content;
			if (typeof content !== "string" || !content.trim())
				throw new AIError("Empty answer");
			try {
				return JSON.parse(content);
			} catch (error) {
				throw new AIError("Answer is not valid JSON", { cause: error });
			}
		},
	};
}

/**
 * Magpie TTS Multilingual hospedado (REST, sem streaming): multipart → WAV PCM s16le mono 22050 Hz.
 * `url` é o endpoint completo (`.../v1/audio/synthesize` da função NVCF), porque a NVIDIA troca a função.
 */
export function nvidiaSpeech(
	o: Omit<NvidiaOptions, "baseUrl"> & { url: string; voice: string },
): SpeechModel {
	return {
		voice: o.voice,
		async synthesize(text) {
			const form = new FormData();
			form.set("text", text);
			form.set("language", "pt-BR");
			form.set("voice", o.voice);
			form.set("encoding", "LINEAR_PCM");
			form.set("sample_rate_hz", "22050");
			// Sem content-type: o fetch põe o boundary do multipart
			const res = await send(o, o.url, "/audio/synthesize", {
				body: form,
			});
			const audio = Buffer.from(await res.arrayBuffer());
			if (!audio.length) throw new AIError("NVIDIA speech: empty audio");
			return audio;
		},
	};
}
