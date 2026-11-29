import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import { assertDevTarget, devFetch } from "./dev-target.js";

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

describe("devFetch", () => {
	it("não segue redirect: 3xx vira erro; 2xx passa", async () => {
		let followed = false;
		const server = createServer((req, res) => {
			if (req.url === "/prod") followed = true;
			if (req.url === "/ok") return res.end("ok");
			res.writeHead(302, { location: "/prod" }).end();
		});
		await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
		const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
		try {
			await expect(devFetch(new URL(`${base}/x`))).rejects.toThrow(/302/);
			expect(followed).toBe(false);
			expect((await devFetch(new URL(`${base}/ok`))).status).toBe(200);
		} finally {
			server.close();
		}
	});
});
