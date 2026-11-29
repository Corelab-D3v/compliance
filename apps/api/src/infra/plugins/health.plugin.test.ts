import Fastify from "fastify";
import { expect, it } from "vitest";
import healthPlugin from "./health.plugin.js";

it("GET / redireciona para a documentação", async () => {
	const fastify = Fastify();
	await fastify.register(healthPlugin);
	const res = await fastify.inject({ url: "/" });
	expect(res.statusCode).toBe(302);
	expect(res.headers.location).toBe("/docs");
	await fastify.close();
});
