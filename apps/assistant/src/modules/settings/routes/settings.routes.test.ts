import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { container } from "@/core/di/container.js";
import { ModelSettings } from "@/infra/ai/model-settings.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { SettingsController } from "@/modules/settings/controllers/settings.controller.js";
import { fakeChat, silentLog } from "@/testing/fakes.js";
import { settingsRoutes } from "./index.js";

const KEY = { "x-internal-key": "test-internal-key-0123456789abcdef" };
const options = [
	{ id: "nvidia:a", label: "A", available: true },
	{ id: "gemini:b@0", label: "B", available: true },
];
const defaults = {
	ensemble: false,
	graphRag: true,
	model: "nvidia:a",
	members: ["nvidia:a", "gemini:b@0"],
};
const saved = { ...defaults, ensemble: true, model: "gemini:b@0" };

describe("rotas de configuração (internas)", () => {
	let fastify: FastifyInstance;
	const load = vi.fn(async () => saved);

	beforeAll(async () => {
		container.register({
			settingsController: asValue(
				new SettingsController({
					modelSettings: new ModelSettings({
						options,
						defaults,
						chatFor: (id) => ({ ...fakeChat({}), model: id }),
						load,
						logger: silentLog,
					}),
					modelOptions: options,
					settingsDefaults: defaults,
				}),
			),
		});
		fastify = Fastify();
		await fastify.register(errorHandlerPlugin);
		await fastify.register(settingsRoutes);
		await fastify.ready();
	});
	afterAll(() => fastify.close());

	it("401 sem a chave interna, nas duas rotas", async () => {
		expect((await fastify.inject({ url: "/models" })).statusCode).toBe(401);
		const refresh = await fastify.inject({
			method: "POST",
			url: "/settings/refresh",
		});
		expect(refresh.statusCode).toBe(401);
		expect(load).not.toHaveBeenCalled();
	});

	it("GET /models devolve a allowlist, o padrão e a ativa", async () => {
		const res = await fastify.inject({ url: "/models", headers: KEY });
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({
			options,
			defaults,
			active: { ...defaults, source: "env" },
		});
	});

	it("POST /settings/refresh relê a API e passa a valer na hora", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/settings/refresh",
			headers: KEY,
		});
		expect(res.statusCode).toBe(200);
		expect(load).toHaveBeenCalledTimes(1);
		expect(res.json().active).toEqual({ ...saved, source: "api" });
	});
});
