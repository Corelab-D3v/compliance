import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import Fastify from "fastify";
import {
	hasZodFastifySchemaValidationErrors,
	serializerCompiler,
	validatorCompiler,
	type ZodTypeProvider,
} from "fastify-type-provider-zod";
import {
	type AssistantDeps,
	answerQuestion,
	PROMPT_VERSION,
} from "@/assistant/answer.js";
import { AnswerSchema, AskBodySchema } from "@/assistant/schemas.js";
import { todayInSaoPaulo } from "@/corpus/parse.js";

export type AppOptions = Omit<AssistantDeps, "log"> & {
	rateLimitMax: number;
	askRateLimitMax: number;
	/** O corpus já foi indexado (a ingestão roda em segundo plano no boot). */
	isIngested: () => boolean;
	logger?: boolean;
};

export async function buildApp(o: AppOptions) {
	const app = Fastify({
		logger: o.logger ?? false,
	}).withTypeProvider<ZodTypeProvider>();
	app.setValidatorCompiler(validatorCompiler);
	app.setSerializerCompiler(serializerCompiler);

	await app.register(cors, { origin: true, methods: ["GET", "POST"] });
	await app.register(helmet, { contentSecurityPolicy: false });
	await app.register(rateLimit, {
		max: o.rateLimitMax,
		timeWindow: "1 minute",
	});

	app.setErrorHandler((error, _request, reply) => {
		if (hasZodFastifySchemaValidationErrors(error)) {
			return reply.status(400).send({
				statusCode: 400,
				error: "VALIDATION_ERROR",
				message: "Validation failed",
				details: error.validation,
			});
		}
		const statusCode = (error as { statusCode?: number }).statusCode;
		if (statusCode === 429) return reply.status(429).send(error);
		app.log.error(error);
		return reply.status(500).send({
			statusCode: 500,
			error: "INTERNAL_ERROR",
			message: "Internal Server Error",
		});
	});

	app.get("/health", async () => ({ status: "ok" }));

	app.get("/ready", async (_request, reply) => {
		const checks = {
			vectorStore: (await o.store.ping()) ? "up" : "down",
			corpus: o.isIngested() ? "indexed" : "pending",
			ai: o.chat ? "configured" : "disabled",
		};
		const ok = checks.vectorStore === "up" && checks.corpus === "indexed";
		return reply
			.status(ok ? 200 : 503)
			.send({ status: ok ? "ok" : "degraded", checks });
	});

	app.post(
		"/questions",
		{
			config: {
				rateLimit: { max: o.askRateLimitMax, timeWindow: "1 minute" },
			},
			schema: {
				body: AskBodySchema,
				response: { 200: AnswerSchema },
			},
		},
		async (request) => {
			const started = Date.now();
			const { question } = request.body;
			const referenceDate = request.body.referenceDate ?? todayInSaoPaulo();
			const { reason, ...answer } = await answerQuestion(
				{ ...o, log: request.log },
				question,
				referenceDate,
			);
			// Registro de cada resposta com a fonte (cenário fictício: a pergunta é dado de teste)
			request.log.info(
				{
					event: "answer",
					prompt: PROMPT_VERSION,
					model: o.chat?.model ?? null,
					referenceDate,
					question: question.slice(0, 300),
					action: answer.action,
					reason,
					sources: answer.sources.map((s) => `${s.document}#${s.item}`),
					ms: Date.now() - started,
				},
				"answer",
			);
			return answer;
		},
	);

	return app;
}
