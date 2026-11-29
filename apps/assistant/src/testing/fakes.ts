import type { FastifyBaseLogger } from "fastify";
import type { ChatModel, Embedder } from "@/infra/ai/nvidia.js";

// Fakes compartilhados pelos testes: nada sai para a rede.

/** Embedding por palavras (hash em 64 posições): suficiente para a busca achar o item certo. */
export const fakeEmbedder: Embedder = {
	model: "fake",
	async embed(texts) {
		return texts.map((t) => {
			const v = new Array(64).fill(0);
			for (const word of t.toLowerCase().match(/\p{L}+|\d+/gu) ?? []) {
				let h = 0;
				for (const ch of word) h = (h * 31 + ch.charCodeAt(0)) % 64;
				v[h] += 1;
			}
			return v;
		});
	},
};

export const fakeChat = (
	reply: unknown | ((system: string, user: string) => unknown),
): ChatModel & { calls: string[]; systems: string[] } => {
	const calls: string[] = [];
	const systems: string[] = [];
	return {
		model: "fake-chat",
		calls,
		systems,
		async completeJson(system, user) {
			calls.push(user);
			systems.push(system);
			return typeof reply === "function"
				? (reply as (system: string, user: string) => unknown)(system, user)
				: reply;
		},
	};
};

export const silentLog = {
	error() {},
	info() {},
	warn() {},
} as unknown as FastifyBaseLogger;
