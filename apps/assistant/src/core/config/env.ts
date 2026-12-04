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
	// Voz da Lina (Magpie TTS hospedado). Endpoint completo da função NVCF, porque a NVIDIA troca a função.
	AI_TTS_URL: z
		.url()
		.default(
			"https://877104f7-e885-42b9-8de8-f6e4c6303969.invocation.api.nvcf.nvidia.com/v1/audio/synthesize",
		),
	// Não use a Louise: engole números ("20", "7.2")
	AI_TTS_VOICE: z.string().default("Magpie-Multilingual.PT-BR.Isabela"),
	QDRANT_URL: z.url().default("http://localhost:6333"),
	QDRANT_API_KEY: z.string().optional(),
	QDRANT_COLLECTION: z.string().default("corpus"),
	RETRIEVAL_TOP_K: z.coerce.number().int().min(1).default(4),
	// Memória do cliente (logado e com consentimento): similaridade mínima (cosseno) para lembrar
	MEMORY_MIN_SCORE: z.coerce.number().min(0).max(1).default(0.3),
	MEMORY_RECENT: z.coerce.number().int().min(0).max(10).default(3),
	// GraphRAG: o grafo do corpus (Apache AGE) refina a busca vetorial. Sem URL, o grafo fica em
	// memória no próprio processo. off = só a busca vetorial (para comparar no npm run eval).
	GRAPH_DATABASE_URL: z.string().optional(),
	GRAPH_RAG: z.enum(["on", "off"]).default("on"),
	// Calibração da fusão vetor + grafo (README, "Calibração"). Sem valor, o padrão de graph-retrieval.ts.
	GRAPH_RRF_WEIGHT: z.coerce.number().min(0).optional(),
	GRAPH_MAX_INSERTS: z.coerce.number().int().min(0).optional(),
	GRAPH_HUB_DAMPING: z.coerce.number().min(0).optional(),
	// Ensemble: os mesmos trechos vão a vários assistentes e uma votação determinística escolhe.
	// Membros: nvidia:<modelo>[@temperatura],gemini:<modelo>[@temperatura],anthropic:<modelo>. Padrão: o Nemotron
	// de AI_CHAT_MODEL, o Gemini de AI_GEMINI_MODEL e o Nemotron de novo com temperatura 0.7.
	ENSEMBLE: z.enum(["on", "off"]).default("off"),
	ENSEMBLE_MEMBERS: z.string().optional(),
	GEMINI_API_KEY: z.string().optional(),
	AI_GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
	// Claude (Anthropic): lê os arquivos que o cliente envia no chat (POST /attachment-extraction) e, opcional,
	// responde pelo painel (modelo único ou ensemble, nunca no padrão). Sem chave, os dois ficam indisponíveis.
	ANTHROPIC_API_KEY: z.string().optional(),
	AI_ANTHROPIC_MODEL: z.string().default("claude-sonnet-5-5"),
	// Cada pergunta gasta cota da NVIDIA: limite por visitante só nesta rota
	ASK_RATE_LIMIT_MAX: z.coerce.number().int().default(10),
	// Cada leitura em voz alta também gasta cota: limite próprio por visitante
	SPEECH_RATE_LIMIT_MAX: z.coerce.number().int().default(10),
	RATE_LIMIT_MAX: z.coerce.number().int().default(100),
	// Contadores do limite no Valkey: sobrevivem a reinício e valem entre instâncias. Sem URL, memória.
	REDIS_URL: z.string().optional(),
	// Só o id do projeto: verifyIdToken confere a assinatura com as chaves públicas do Google, sem conta
	// de serviço. Com ele, quem está logado conta pelo uid (limite 2x); sem ele, tudo conta pelo IP.
	FIREBASE_PROJECT_ID: z.string().min(1).optional(),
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
