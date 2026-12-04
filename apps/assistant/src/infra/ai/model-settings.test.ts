import { describe, expect, it, vi } from "vitest";
import { fakeChat, silentLog } from "@/testing/fakes.js";
import { modelOptions } from "./members.js";
import {
	type AssistantSettings,
	apiSettingsLoader,
	invalidReason,
	ModelSettings,
	settingsFromEnv,
} from "./model-settings.js";

const ENV = {
	ENSEMBLE: "off" as const,
	GRAPH_RAG: "on" as const,
	AI_CHAT_MODEL: "nvidia/nemotron-3-ultra-550b-a55b",
	AI_GEMINI_MODEL: "gemini-2.5-flash",
	ENSEMBLE_MEMBERS: undefined,
	NVIDIA_API_KEY: "nv",
	GEMINI_API_KEY: "gm",
	AI_ANTHROPIC_MODEL: "claude-sonnet-5-5",
	ANTHROPIC_API_KEY: undefined,
};
const NEMO = "nvidia:nvidia/nemotron-3-ultra-550b-a55b";
const NEMO_HOT = `${NEMO}@0.7`;
const FLASH = "gemini:gemini-2.5-flash@0";
const LITE = "gemini:gemini-2.5-flash-lite@0";
const SONNET = "anthropic:claude-sonnet-5-5";

const options = modelOptions(ENV);
const defaults = settingsFromEnv(ENV);
const saved: AssistantSettings = {
	ensemble: true,
	graphRag: false,
	model: LITE,
	members: [NEMO, FLASH, LITE],
};

const settings = (load?: () => Promise<AssistantSettings | null>) => {
	const logger = { ...silentLog, warn: vi.fn(), info: vi.fn() };
	const s = new ModelSettings({
		options,
		defaults,
		chatFor: (id) => ({ ...fakeChat({}), model: id }),
		load,
		logger: logger as unknown as typeof silentLog,
	});
	return { s, logger };
};
const names = (s: ModelSettings) => ({
	chat: s.current().chat?.model,
	ensemble: s.current().ensemble?.map((m) => m.model) ?? null,
	graphRag: s.current().graphRag,
});

describe("allowlist", () => {
	it("tem rótulos legíveis, o padrão das envs e marca provedor sem chave", () => {
		expect(options.map((o) => o.id)).toEqual([
			NEMO,
			NEMO_HOT,
			FLASH,
			LITE,
			SONNET,
		]);
		expect(options[1].label).toBe("Nemotron 3 Ultra (NVIDIA), temperatura 0,7");
		// Sem ANTHROPIC_API_KEY o Claude aparece, mas indisponível
		expect(options.at(-1)).toEqual({
			id: SONNET,
			label: "Claude Sonnet 5.5 (Anthropic)",
			available: false,
		});
		expect(
			modelOptions({ ...ENV, ANTHROPIC_API_KEY: "an" }).every(
				(o) => o.available,
			),
		).toBe(true);
		const semGemini = modelOptions({ ...ENV, GEMINI_API_KEY: undefined });
		expect(semGemini.find((o) => o.id === FLASH)?.available).toBe(false);
		// Membro das envs entra na lista
		expect(
			modelOptions({ ...ENV, ENSEMBLE_MEMBERS: "gemini:gemini-3-pro" }).map(
				(o) => o.id,
			),
		).toContain("gemini:gemini-3-pro");
	});

	it("o padrão das envs é o comportamento de antes", () => {
		expect(defaults).toEqual({
			ensemble: false,
			graphRag: true,
			model: NEMO,
			members: [NEMO, FLASH, NEMO_HOT],
		});
		expect(invalidReason(defaults, options)).toBeNull();
	});

	it("recusa id fora da lista, sem chave, membro repetido e tamanho errado", () => {
		const bad = (over: Partial<AssistantSettings>, opts = options) =>
			invalidReason({ ...saved, ...over }, opts);
		expect(invalidReason(saved, options)).toBeNull();
		expect(bad({ model: "nvidia:qualquer/um" })).toMatch(/fora da lista/);
		// Claude sem chave: na lista, mas recusado
		expect(bad({ model: SONNET })).toMatch(/fora da lista/);
		expect(bad({ members: [NEMO, "openai:gpt"] })).toMatch(/fora da lista/);
		expect(bad({ members: [NEMO] })).toMatch(/2 ou 3/);
		expect(bad({ members: [NEMO, NEMO] })).toMatch(/repetido/);
		expect(
			bad({}, modelOptions({ ...ENV, GEMINI_API_KEY: undefined })),
		).not.toBeNull();
	});
});

describe("ModelSettings", () => {
	it("sem API, fica nas envs", async () => {
		const { s } = settings();
		await s.refresh();
		expect(names(s)).toEqual({
			chat: NEMO,
			ensemble: null,
			graphRag: true,
		});
		expect(s.state.source).toBe("env");
	});

	it("troca de modo sem reiniciar quando a API muda", async () => {
		let next: AssistantSettings | null = saved;
		const { s } = settings(async () => next);
		await s.refresh();
		expect(names(s)).toEqual({
			chat: LITE,
			ensemble: [NEMO, FLASH, LITE],
			graphRag: false,
		});
		expect(s.state).toMatchObject({ source: "api", model: LITE });
		next = { ...saved, ensemble: false, graphRag: true };
		await s.refresh();
		expect(names(s)).toEqual({ chat: LITE, ensemble: null, graphRag: true });
		// Linha apagada na API: volta às envs
		next = null;
		await s.refresh();
		expect(names(s)).toEqual({ chat: NEMO, ensemble: null, graphRag: true });
	});

	it("API fora do ar mantém o último valor bom; nada carregado = envs", async () => {
		let fail = true;
		const { s, logger } = settings(async () => {
			if (fail) throw new Error("ECONNREFUSED");
			return saved;
		});
		await s.refresh();
		expect(names(s).chat).toBe(NEMO);
		fail = false;
		await s.refresh();
		fail = true;
		await s.refresh();
		expect(names(s).chat).toBe(LITE);
		expect(logger.warn).toHaveBeenCalledTimes(2);
	});

	it("valor fora da allowlist vindo da API cai nas envs com aviso", async () => {
		const { s, logger } = settings(async () => ({
			...saved,
			model: "nvidia:modelo/caro",
		}));
		await s.refresh();
		expect(names(s).chat).toBe(NEMO);
		expect(s.state.source).toBe("env");
		expect(logger.warn).toHaveBeenCalled();
	});

	it("loader lê GET /settings/assistant e lança em erro", async () => {
		const fetchImpl = vi.fn(
			async () => new Response(JSON.stringify({ settings: saved })),
		) as unknown as typeof fetch;
		const load = apiSettingsLoader({ apiUrl: "http://api", fetchImpl });
		expect(await load()).toEqual(saved);
		expect(vi.mocked(fetchImpl).mock.calls[0][0].toString()).toBe(
			"http://api/settings/assistant",
		);
		const down = apiSettingsLoader({
			apiUrl: "http://api",
			fetchImpl: (async () =>
				new Response("", { status: 503 })) as unknown as typeof fetch,
		});
		await expect(down()).rejects.toThrow("503");
	});
});
