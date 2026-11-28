import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "production", "test"])
		.default("development"),
	PORT: z.coerce.number().int().default(3002),
	// Modelos abertos da NVIDIA (build.nvidia.com > API keys). Sem chave, toda pergunta vai para um humano.
	NVIDIA_API_KEY: z.string().optional(),
	AI_BASE_URL: z.url().default("https://integrate.api.nvidia.com/v1"),
	AI_CHAT_MODEL: z.string().default("nvidia/nemotron-3-ultra-550b-a55b"),
	AI_EMBED_MODEL: z.string().default("nvidia/nemotron-3.5-embed-1b"),
	AI_TIMEOUT_S: z.coerce.number().int().default(60),
	QDRANT_URL: z.url().default("http://localhost:6333"),
	QDRANT_API_KEY: z.string().optional(),
	QDRANT_COLLECTION: z.string().default("corpus"),
	RETRIEVAL_TOP_K: z.coerce.number().int().min(1).default(4),
	// Cada pergunta gasta cota da NVIDIA: limite por IP só nesta rota
	ASK_RATE_LIMIT_MAX: z.coerce.number().int().default(10),
	RATE_LIMIT_MAX: z.coerce.number().int().default(100),
	// Chave compartilhada com o site e a API: valida x-client-ip e assina a gravação das interações
	INTERNAL_API_KEY: z.string().min(32).optional(),
	API_URL: z.url().optional(),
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
