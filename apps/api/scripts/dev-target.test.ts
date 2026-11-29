import { describe, expect, it } from "vitest";
import { assertDevTarget } from "./dev-target.js";

describe("assertDevTarget", () => {
	it("aceita development e máquina local", () => {
		for (const url of [
			"https://compliance-api-dev.apps.spacego.store",
			"https://compliance-assistant-dev.apps.spacego.store/",
			"http://localhost:3000",
			"http://127.0.0.1:3002",
		])
			expect(assertDevTarget(url)).toBeInstanceOf(URL);
	});

	it("recusa produção, outros hosts e truques na URL", () => {
		for (const url of [
			"https://compliance-api.apps.spacego.store",
			"https://compliance-assistant.apps.spacego.store",
			"https://compliance-api.apps.spacego.store/?x=-dev.apps.spacego.store",
			"https://a-dev.apps.spacego.store@evil.com",
			"https://x-dev.apps.spacego.store.evil.com",
			"https://localhost.evil.com",
			"https://example.com",
			"não é url",
		])
			expect(() => assertDevTarget(url)).toThrow();
	});
});
