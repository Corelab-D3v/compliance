import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import { serverOptions } from "./server-options.js";

describe("serverOptions", () => {
	it("IP do cliente é o que o proxy acrescentou, não um X-Forwarded-For forjado", async () => {
		const app = Fastify(serverOptions);
		app.get("/ip", async (request) => ({ ip: request.ip }));
		const res = await app.inject({
			url: "/ip",
			remoteAddress: "10.0.0.2",
			headers: { "x-forwarded-for": "9.9.9.9, 200.1.2.3" },
		});
		expect(res.json().ip).toBe("200.1.2.3");
		await app.close();
	});
});
