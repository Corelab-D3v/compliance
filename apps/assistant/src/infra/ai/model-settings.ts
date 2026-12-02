import type { FastifyBaseLogger } from "fastify";
import { z } from "zod";
import type { Env } from "@/core/config/env.js";
import {
	defaultMembers,
	type ModelOption,
	parseMembers,
	specId,
} from "./members.js";
import type { ChatModel } from "./nvidia.js";

/** O que o admin escolhe no painel (gravado na API, `GET /settings/assistant`). Ids da allowlist. */
export const AssistantSettingsSchema = z.object({
	ensemble: z.boolean(),
	graphRag: z.boolean(),
	model: z.string().min(1).max(200),
	members: z.array(z.string().min(1).max(200)).max(3),
});
export type AssistantSettings = z.infer<typeof AssistantSettingsSchema>;

/** Modelos em uso num pedido. Lido uma vez no começo do pedido e repassado (troca no meio não mistura). */
export type ActiveModels = {
	chat: ChatModel | null;
	/** null: modelo único (`chat`). */
	ensemble: ChatModel[] | null;
	graphRag: boolean;
};

export interface IModelSettings {
	current(): ActiveModels;
}

/** Mesma regra da API (`PATCH /settings/assistant`): null = válido. */
export function invalidReason(
	s: AssistantSettings,
	options: ModelOption[],
): string | null {
	const ok = new Set(options.filter((o) => o.available).map((o) => o.id));
	if (!ok.has(s.model)) return `modelo fora da lista: ${s.model}`;
	if (s.members.length < 2 || s.members.length > 3)
		return "o ensemble tem 2 ou 3 membros";
	if (new Set(s.members).size !== s.members.length) return "membro repetido";
	const bad = s.members.find((m) => !ok.has(m));
	return bad ? `membro fora da lista: ${bad}` : null;
}

/** O comportamento de antes desta configuração: as envs. */
export const settingsFromEnv = (
	env: Pick<
		Env,
		| "ENSEMBLE"
		| "GRAPH_RAG"
		| "AI_CHAT_MODEL"
		| "AI_GEMINI_MODEL"
		| "ENSEMBLE_MEMBERS"
	>,
): AssistantSettings => ({
	ensemble: env.ENSEMBLE === "on",
	graphRag: env.GRAPH_RAG === "on",
	model: `nvidia:${env.AI_CHAT_MODEL}`,
	members: parseMembers(
		env.ENSEMBLE_MEMBERS ||
			defaultMembers(env.AI_CHAT_MODEL, env.AI_GEMINI_MODEL),
	).map(specId),
});

/**
 * Configuração em tempo de execução. Começa nas envs; `refresh()` lê a da API (no boot, quando a API
 * avisa e a cada 60 s). Sem linha na API → envs. Valor fora da allowlist → envs (warn). Falha de
 * rede → mantém o último valor bom. O `npm run eval` não usa esta classe: obedece só às envs.
 */
export class ModelSettings implements IModelSettings {
	private settings: AssistantSettings;
	private source: "env" | "api" = "env";
	private active: ActiveModels;
	private chats = new Map<string, ChatModel | null>();

	constructor(
		private o: {
			options: ModelOption[];
			defaults: AssistantSettings;
			/** ChatModel do id da allowlist; null sem chave do provedor. */
			chatFor: (id: string) => ChatModel | null;
			/** Configuração salva na API (null = nenhuma); lança se a API não responder. */
			load?: () => Promise<AssistantSettings | null>;
			logger: FastifyBaseLogger;
		},
	) {
		this.settings = o.defaults;
		this.active = this.build(o.defaults);
	}

	current() {
		return this.active;
	}

	/** O que está valendo e de onde veio (para o painel e o log). */
	get state() {
		return { ...this.settings, source: this.source };
	}

	async refresh() {
		if (!this.o.load) return;
		let saved: AssistantSettings | null;
		try {
			saved = await this.o.load();
		} catch (error) {
			this.o.logger.warn(
				{ err: (error as Error).message },
				"configuração do assistente: API não respondeu, mantém a atual",
			);
			return;
		}
		const why = saved && invalidReason(saved, this.o.options);
		if (why)
			this.o.logger.warn(
				{ why },
				"configuração do assistente inválida, usa as envs",
			);
		const next = saved && !why ? saved : this.o.defaults;
		const source = saved && !why ? "api" : "env";
		if (JSON.stringify(next) === JSON.stringify(this.settings)) {
			this.source = source;
			return;
		}
		this.settings = next;
		this.source = source;
		this.active = this.build(next);
		this.o.logger.info(
			{ ...next, source },
			"configuração do assistente trocada",
		);
	}

	private chat(id: string) {
		if (!this.chats.has(id)) this.chats.set(id, this.o.chatFor(id));
		return this.chats.get(id) ?? null;
	}

	private build(s: AssistantSettings): ActiveModels {
		const members = s.ensemble
			? s.members.flatMap((id) => this.chat(id) ?? [])
			: [];
		if (s.ensemble && members.length < 2)
			this.o.logger.error(
				"ensemble: menos de 2 membros com chave, segue com um modelo só",
			);
		return {
			chat: this.chat(s.model),
			ensemble: members.length >= 2 ? members : null,
			graphRag: s.graphRag,
		};
	}
}

/** Lê `GET /settings/assistant` da API (rota pública). Lança em erro: quem chama mantém o atual. */
export function apiSettingsLoader(o: {
	apiUrl: string;
	timeoutMs?: number;
	fetchImpl?: typeof fetch;
}) {
	const Body = z.object({ settings: AssistantSettingsSchema.nullable() });
	return async () => {
		const res = await (o.fetchImpl ?? fetch)(
			new URL("/settings/assistant", o.apiUrl),
			{ signal: AbortSignal.timeout(o.timeoutMs ?? 5000) },
		);
		if (!res.ok) throw new Error(`API respondeu ${res.status}`);
		return Body.parse(await res.json()).settings;
	};
}
