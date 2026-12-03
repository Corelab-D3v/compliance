import rateLimit from "@fastify/rate-limit";
import { asValue } from "awilix";
import Fastify, { type FastifyReply, type FastifyRequest } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { Redis } from "ioredis";
import { describe, expect, it } from "vitest";
import { container } from "@/core/di/container.js";
import { rateLimitOptions } from "@/infra/plugins/rate-limit.js";
import { questionsRoutes } from "@/modules/questions/routes/index.js";
import { registerFakeAuth, USER } from "@/testing/fake-auth.js";
import { redisOptions } from "./client.js";

// Cliente real com as opções de produção apontando para uma porta sem Valkey: /question segue respondendo
describe("Valkey fora (cliente ioredis real)", () => {
	it("o limite falha aberto: /question chega ao controller, sem 429 nem 500 e sem travar", async () => {
		const down = new Redis("redis://127.0.0.1:1", redisOptions);
		down.on("error", () => {}); // só o aviso de reconexão; o que importa é o comando falhar
		// O controller real chamaria a IA: aqui só importa passar pelos limites, então ele responde 503
		const busy = async (_request: FastifyRequest, reply: FastifyReply) =>
			reply.code(503).send({ statusCode: 503, error: "BUSY", message: "x" });
		container.register({
			questionsController: asValue({ ask: busy, askStream: busy }),
		});
		const fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		try {
			await fastify.register(rateLimit, rateLimitOptions(down, 1));
			await registerFakeAuth(fastify);
			await fastify.register(questionsRoutes, { prefix: "/question" });
			const started = Date.now();
			const ask = (headers = {}) =>
				fastify
					.inject({
						method: "POST",
						url: "/question",
						payload: { question: "Qual a taxa fixa?" },
						headers,
					})
					.then((r) => r.statusCode);
			// ASK_RATE_LIMIT_MAX=3 nos testes: com o Valkey de pé a 4ª (anônima) já seria 429
			const codes = [];
			for (let i = 0; i < 5; i++) codes.push(await ask());
			codes.push(await ask(USER));
			expect(codes).toEqual([503, 503, 503, 503, 503, 503]);
			expect(Date.now() - started).toBeLessThan(5000);
		} finally {
			await fastify.close();
			down.disconnect();
		}
	}, 10_000);
});
