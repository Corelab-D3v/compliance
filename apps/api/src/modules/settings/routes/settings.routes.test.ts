import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { container } from "@/core/di/container.js";
import type { ModelCatalog } from "@/infra/assistant/assistant-models.js";
import type { AssistantSettingsRow } from "@/infra/db/schema/index.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { SettingsController } from "@/modules/settings/controllers/settings.controller.js";
import { SettingsService } from "@/modules/settings/services/settings.service.js";
import { ADMIN, registerFakeAuth, USER } from "@/testing/fake-auth.js";
import { settingsRoutes } from "./index.js";

const NEMO = "nvidia:nvidia/nemotron-3-ultra-550b-a55b";
const FLASH = "gemini:gemini-2.5-flash@0";
const LITE = "gemini:gemini-2.5-flash-lite@0";
const catalog: ModelCatalog = {
	options: [
		{ id: NEMO, label: "Nemotron 3 Ultra (NVIDIA)", available: true },
		{ id: FLASH, label: "Gemini 2.5 Flash (Google)", available: true },
		{ id: LITE, label: "Gemini 2.5 Flash-Lite (Google)", available: false },
	],
	defaults: {
		ensemble: false,
		graphRag: true,
		model: NEMO,
		members: [NEMO, FLASH],
	},
};
const body = {
	ensemble: true,
	graphRag: false,
	model: FLASH,
	members: [NEMO, FLASH],
};

async function build(verifier?: null) {
	let row: AssistantSettingsRow | null = null;
	const repo = {
		get: vi.fn(async () => row),
		save: vi.fn(async (s: typeof body, updatedBy: string) => {
			row = { id: 1, ...s, updatedBy, updatedAt: new Date() };
		}),
	};
	const assistant = {
		catalog: vi.fn(async (): Promise<ModelCatalog | null> => catalog),
		notify: vi.fn(async () => {}),
	};
	container.register({
		settingsController: asValue(
			new SettingsController({
				settingsService: new SettingsService({
					settingsRepository: repo,
					assistantModels: assistant,
				}),
			}),
		),
	});
	const fastify = Fastify();
	fastify.setValidatorCompiler(validatorCompiler);
	fastify.setSerializerCompiler(serializerCompiler);
	await fastify.register(errorHandlerPlugin);
	await registerFakeAuth(fastify, verifier);
	await fastify.register(settingsRoutes, { prefix: "/settings" });
	await fastify.ready();
	return { fastify, repo, assistant };
}

const patch = (
	fastify: FastifyInstance,
	payload: unknown,
	headers: Record<string, string> = ADMIN,
) =>
	fastify.inject({
		method: "PATCH",
		url: "/settings/assistant",
		headers,
		payload: payload as object,
	});

describe("settings routes", () => {
	let t: Awaited<ReturnType<typeof build>>;
	beforeAll(async () => {
		t = await build();
	});
	afterAll(() => t.fastify.close());
	beforeEach(() => vi.clearAllMocks());

	it("GET público: sem nada salvo, o padrão das envs e a allowlist", async () => {
		const res = await t.fastify.inject({ url: "/settings/assistant" });
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({
			settings: null,
			updatedAt: null,
			defaults: catalog.defaults,
			options: catalog.options,
		});
	});

	it("PATCH: 401 sem token, 403 sem a claim; nada gravado nem avisado", async () => {
		expect((await patch(t.fastify, body, {})).statusCode).toBe(401);
		expect(
			(await patch(t.fastify, body, { authorization: "Bearer lixo" }))
				.statusCode,
		).toBe(401);
		expect((await patch(t.fastify, body, USER)).statusCode).toBe(403);
		// O login é checado antes da validação: sem token, corpo inválido também é 401 (não expõe o schema)
		const invalid = await patch(t.fastify, { ensemble: true }, {});
		expect(invalid.statusCode).toBe(401);
		expect(invalid.body).not.toContain("members");
		expect(t.repo.save).not.toHaveBeenCalled();
		expect(t.assistant.notify).not.toHaveBeenCalled();
	});

	it("PATCH: 400 fora da allowlist, sem chave, repetido ou com 1 ou 4 membros", async () => {
		for (const bad of [
			{ ...body, model: "nvidia:qualquer/modelo-caro" },
			{ ...body, model: LITE }, // na lista, mas sem chave no assistente
			{ ...body, members: [NEMO, "openai:gpt-5"] },
			{ ...body, members: [NEMO, NEMO] },
			{ ...body, members: [NEMO] },
			{ ...body, members: [NEMO, FLASH, NEMO, FLASH] },
			{ ensemble: true },
		]) {
			const res = await patch(t.fastify, bad);
			expect(res.statusCode, JSON.stringify(bad)).toBe(400);
		}
		expect(t.repo.save).not.toHaveBeenCalled();
		expect(t.assistant.notify).not.toHaveBeenCalled();
	});

	it("PATCH 200: grava com o autor, avisa o assistente e não devolve o uid", async () => {
		const res = await patch(t.fastify, body);
		expect(res.statusCode).toBe(200);
		expect(t.repo.save).toHaveBeenCalledWith(body, "admin-1");
		expect(t.assistant.notify).toHaveBeenCalledTimes(1);
		// Avisa depois de gravar: o assistente relê a linha nova
		expect(t.repo.save.mock.invocationCallOrder[0]).toBeLessThan(
			t.assistant.notify.mock.invocationCallOrder[0],
		);
		expect(res.json()).toMatchObject({ settings: body });
		expect(res.json().updatedAt).toEqual(expect.any(String));
		expect(res.body).not.toContain("admin-1");
		const get = await t.fastify.inject({ url: "/settings/assistant" });
		expect(get.json().settings).toEqual(body);
		expect(get.body).not.toContain("admin-1");
	});

	it("PATCH 503 sem a allowlist do assistente (nunca aceita id sem conferir)", async () => {
		t.assistant.catalog.mockResolvedValueOnce(null);
		const res = await patch(t.fastify, body);
		expect(res.statusCode).toBe(503);
		expect(res.json().error).toBe("ASSISTANT_UNAVAILABLE");
		expect(t.repo.save).not.toHaveBeenCalled();
	});

	it("GET não cai com o assistente fora: opções vazias", async () => {
		t.assistant.catalog.mockResolvedValueOnce(null);
		const res = await t.fastify.inject({ url: "/settings/assistant" });
		expect(res.statusCode).toBe(200);
		expect(res.json()).toMatchObject({ defaults: null, options: [] });
	});
});

describe("settings routes: login desligado", () => {
	it("PATCH responde 503 e não grava", async () => {
		const t = await build(null);
		const res = await patch(t.fastify, body);
		expect(res.statusCode).toBe(503);
		expect(t.repo.save).not.toHaveBeenCalled();
		await t.fastify.close();
	});
});
