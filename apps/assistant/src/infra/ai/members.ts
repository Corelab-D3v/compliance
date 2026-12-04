import type { Env } from "@/core/config/env.js";
import { anthropicChat } from "./anthropic.js";
import { geminiChat } from "./gemini.js";
import { type ChatModel, nvidiaChat } from "./nvidia.js";

export type MemberSpec = {
	provider: "nvidia" | "gemini" | "anthropic";
	model: string;
	temperature?: number;
};

/** `nvidia:<modelo>[@temperatura],gemini:<modelo>[@temperatura],anthropic:<modelo>...` → specs. Lança em spec malformada. */
export function parseMembers(spec: string): MemberSpec[] {
	return spec
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => {
			const match = /^(nvidia|gemini|anthropic):([^@\s]+)(?:@([\d.]+))?$/.exec(
				s,
			);
			if (!match) throw new Error(`ENSEMBLE_MEMBERS: membro inválido "${s}"`);
			const [, provider, model, t] = match;
			return {
				provider: provider as MemberSpec["provider"],
				model,
				...(t !== undefined && { temperature: Number(t) }),
			};
		});
}

/** Padrão: o Nemotron atual, o Gemini e o próprio Nemotron com outra temperatura. */
export const defaultMembers = (chatModel: string, geminiModel: string) =>
	`nvidia:${chatModel},gemini:${geminiModel}@0,nvidia:${chatModel}@0.7`;

/**
 * Membros do ensemble, usado pelo container e pelo `npm run eval` (mesma configuração nos dois).
 * Membro sem chave fica de fora (`skipped`); com menos de 2, não há ensemble (null).
 */
export function buildEnsemble(o: {
	spec: string;
	timeoutS: number;
	nvidia: { apiKey: string; baseUrl: string } | null;
	geminiApiKey?: string;
	anthropicApiKey?: string;
}): { members: ChatModel[] | null; skipped: string[] } {
	const members: ChatModel[] = [];
	const skipped: string[] = [];
	for (const m of parseMembers(o.spec)) {
		const chat = chatFor(m, o);
		if (chat) members.push(chat);
		else skipped.push(`${m.provider}:${m.model}`);
	}
	return { members: members.length >= 2 ? members : null, skipped };
}

type Keys = {
	timeoutS: number;
	nvidia: { apiKey: string; baseUrl: string } | null;
	geminiApiKey?: string;
	anthropicApiKey?: string;
};

/** Um ChatModel para a spec; null quando o provedor não tem chave. */
export function chatFor(m: MemberSpec, o: Keys): ChatModel | null {
	const common = {
		model: m.model,
		temperature: m.temperature,
		timeoutS: o.timeoutS,
	};
	if (m.provider === "nvidia" && o.nvidia)
		return nvidiaChat({ ...o.nvidia, ...common });
	if (m.provider === "gemini" && o.geminiApiKey)
		return geminiChat({ ...common, apiKey: o.geminiApiKey });
	if (m.provider === "anthropic" && o.anthropicApiKey)
		return anthropicChat({ ...common, apiKey: o.anthropicApiKey });
	return null;
}

/** Montagem a partir do ambiente: a mesma no container e no `npm run eval`. */
export const ensembleFromEnv = (
	env: Pick<
		Env,
		| "ENSEMBLE_MEMBERS"
		| "AI_CHAT_MODEL"
		| "AI_GEMINI_MODEL"
		| "AI_TIMEOUT_S"
		| "GEMINI_API_KEY"
		| "ANTHROPIC_API_KEY"
	>,
	nvidia: { apiKey: string; baseUrl: string } | null,
) =>
	buildEnsemble({
		// || e não ??: ENSEMBLE_MEMBERS= vazio no .env também cai no padrão
		spec:
			env.ENSEMBLE_MEMBERS ||
			defaultMembers(env.AI_CHAT_MODEL, env.AI_GEMINI_MODEL),
		timeoutS: env.AI_TIMEOUT_S,
		nvidia,
		geminiApiKey: env.GEMINI_API_KEY,
		anthropicApiKey: env.ANTHROPIC_API_KEY,
	});

/** Id canônico de uma spec (o mesmo formato de ENSEMBLE_MEMBERS): `gemini:gemini-2.5-flash@0`. */
export const specId = (m: MemberSpec) =>
	`${m.provider}:${m.model}${m.temperature === undefined ? "" : `@${m.temperature}`}`;

const NAMES: Record<string, string> = {
	"nvidia/nemotron-3-ultra-550b-a55b": "Nemotron 3 Ultra (NVIDIA)",
	"gemini-2.5-flash": "Gemini 2.5 Flash (Google, instável no plano gratuito)",
	"gemini-2.5-flash-lite":
		"Gemini 2.5 Flash-Lite (Google, instável no plano gratuito)",
	"claude-sonnet-5-5": "Claude Sonnet 5.5 (Anthropic)",
};

const labelOf = (m: MemberSpec) =>
	`${NAMES[m.model] ?? m.model}${m.temperature ? `, temperatura ${String(m.temperature).replace(".", ",")}` : ""}`;

export type ModelOption = { id: string; label: string; available: boolean };

/**
 * Allowlist do que o admin pode escolher no painel (modelo único e membros do ensemble).
 * Só daqui: a API valida contra esta lista e o assistente confere de novo o que lê.
 * Inclui os modelos das envs (o padrão sempre está na lista); `available` = provedor com chave.
 */
export function modelOptions(
	env: Pick<
		Env,
		| "AI_CHAT_MODEL"
		| "AI_GEMINI_MODEL"
		| "AI_ANTHROPIC_MODEL"
		| "ENSEMBLE_MEMBERS"
		| "NVIDIA_API_KEY"
		| "GEMINI_API_KEY"
		| "ANTHROPIC_API_KEY"
	>,
): ModelOption[] {
	const specs = parseMembers(
		[
			`nvidia:${env.AI_CHAT_MODEL}`,
			`nvidia:${env.AI_CHAT_MODEL}@0.7`,
			`gemini:${env.AI_GEMINI_MODEL}@0`,
			"gemini:gemini-2.5-flash@0",
			"gemini:gemini-2.5-flash-lite@0",
			// Sem temperatura: o Sonnet 5.5 recusa valor fora do padrão
			`anthropic:${env.AI_ANTHROPIC_MODEL}`,
			env.ENSEMBLE_MEMBERS ?? "",
		].join(","),
	);
	const keys = {
		nvidia: env.NVIDIA_API_KEY,
		gemini: env.GEMINI_API_KEY,
		anthropic: env.ANTHROPIC_API_KEY,
	};
	const seen = new Map<string, ModelOption>();
	for (const m of specs) {
		const id = specId(m);
		if (!seen.has(id))
			seen.set(id, {
				id,
				label: labelOf(m),
				available: Boolean(keys[m.provider]),
			});
	}
	return [...seen.values()];
}
