import type { FastifyRequest } from "fastify";
import { describe, expect, it } from "vitest";
import { clientIp } from "./client-ip.js";

const KEY = "test-internal-key-0123456789abcdef";
const req = (headers: Record<string, string>) =>
	({ ip: "10.0.0.5", headers }) as unknown as FastifyRequest;

describe("clientIp", () => {
	it("usa x-client-ip quando a chave interna é válida", () => {
		expect(
			clientIp(req({ "x-internal-key": KEY, "x-client-ip": "200.1.2.3" })),
		).toBe("200.1.2.3");
	});

	it("ignora x-client-ip sem chave ou com chave errada", () => {
		expect(clientIp(req({ "x-client-ip": "200.1.2.3" }))).toBe("10.0.0.5");
		expect(
			clientIp(req({ "x-internal-key": "errada", "x-client-ip": "200.1.2.3" })),
		).toBe("10.0.0.5");
	});

	it("ignora x-client-ip inválido mesmo com chave", () => {
		expect(clientIp(req({ "x-internal-key": KEY, "x-client-ip": "abc" }))).toBe(
			"10.0.0.5",
		);
	});
});
