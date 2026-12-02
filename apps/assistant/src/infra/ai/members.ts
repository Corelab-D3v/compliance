import type { Env } from "@/core/config/env.js";
import { geminiChat } from "./gemini.js";
import { type ChatModel, nvidiaChat } from "./nvidia.js";

export type MemberSpec = {
	provider: "nvidia" | "gemini";
	model: string;
	temperature?: number;
};

/** `nvidia:<modelo>[@temperatura],gemini:<modelo>[@temperatura],...` → specs. Lança em spec malformada. */
export function parseMembers(spec: string): MemberSpec[] {
	return spec
		.split(",")
		.map((s) => s.trim())
		.filter(Boolean)
		.map((s) => {
			const match = /^(nvidia|gemini):([^@\s]+)(?:@([\d.]+))?$/.exec(s);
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
}): { members: ChatModel[] | null; skipped: string[] } {
	const members: ChatModel[] = [];
	const skipped: string[] = [];
	for (const m of parseMembers(o.spec)) {
		const common = {
			model: m.model,
			temperature: m.temperature,
			timeoutS: o.timeoutS,
		};
		if (m.provider === "nvidia" && o.nvidia)
			members.push(nvidiaChat({ ...o.nvidia, ...common }));
		else if (m.provider === "gemini" && o.geminiApiKey)
			members.push(geminiChat({ ...common, apiKey: o.geminiApiKey }));
		else skipped.push(`${m.provider}:${m.model}`);
	}
	return { members: members.length >= 2 ? members : null, skipped };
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
	});
