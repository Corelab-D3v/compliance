import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
	PORT: z.coerce.number().int().default(3000),
	DATABASE_URL: z.string().min(1),
	SENTRY_DSN: z.string().optional(),
	REDIS_URL: z.string().optional(),
	// Firebase Admin (auth). Opcionais: sem elas, só as rotas públicas funcionam (a demo do desafio não tem login)
	FIREBASE_PROJECT_ID: z.string().optional(),
	FIREBASE_CLIENT_EMAIL: z.string().optional(),
	FIREBASE_PRIVATE_KEY: z.string().optional(),
	// Chave que o assistente manda em x-internal-key para gravar interações. Sem ela, a gravação responde 401.
	INTERNAL_API_KEY: z.string().min(32).optional(),
	// Rate limit global
	RATE_LIMIT_MAX: z.coerce.number().int().default(50),
	RATE_LIMIT_WINDOW: z.string().default("1 minute"),
	// Adicione outras variáveis conforme o projeto crescer
});

export type Env = z.infer<typeof envSchema>;

function validateEnv(): Env {
	const result = envSchema.safeParse(process.env);
	if (!result.success) {
		console.error("❌ Invalid environment variables:");
		for (const issue of result.error.issues) {
			console.error(`  - ${issue.path.join(".")}: ${issue.message}`);
		}
		process.exit(1);
	}
	return result.data;
}

export const env = validateEnv();
