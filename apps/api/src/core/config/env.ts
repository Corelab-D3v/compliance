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
	// Chave que o assistente manda em x-internal-key para gravar interações. Sem ela, a gravação responde 401.
	INTERNAL_API_KEY: z.string().min(32).optional(),
	// R2 (Cloudflare) para documentos e anexos. Sem os quatro, upload e download respondem 503.
	R2_ENDPOINT: z.url().optional(),
	R2_ACCESS_KEY_ID: z.string().optional(),
	R2_SECRET_ACCESS_KEY: z.string().optional(),
	R2_BUCKET: z.string().optional(),
	// Assistente, avisado para reindexar quando os documentos mudam
	ASSISTANT_URL: z.url().optional(),
	// Alerta de incidente por e-mail (Resend). Sem RESEND_API_KEY, não envia nada.
	RESEND_API_KEY: z.string().optional(),
	ALERT_EMAIL_FROM: z
		.string()
		.default("Compliance <alertas@mail.spacego.store>"),
	// O destino real fica só no ambiente (Coolify); o padrão é um endereço reservado que nunca entrega
	ALERT_EMAIL_TO: z.string().default("alertas@exemplo.invalid"),
	// Documentos do kit carregados na primeira subida (tabela vazia)
	CORPUS_SEED_DIR: z.string().default("../assistant/corpus"),
	// Rate limit global
	RATE_LIMIT_MAX: z.coerce.number().int().default(50),
	RATE_LIMIT_WINDOW: z.string().default("1 minute"),
	// Arquivos que o visitante envia na conversa: apagados após esse tempo sem atividade
	CONVERSATION_FILES_TTL_HOURS: z.coerce.number().positive().default(2),
	// Login (Firebase Auth): conta de serviço que valida o ID token. Sem as três, as ações da equipe respondem 503.
	FIREBASE_PROJECT_ID: z.string().min(1).optional(),
	FIREBASE_CLIENT_EMAIL: z.string().min(1).optional(),
	FIREBASE_PRIVATE_KEY: z.string().min(1).optional(),
	// Custom claim que marca a equipe (admin); o lead marca com `npm run set-admin`
	FIREBASE_ADMIN_CLAIM: z.string().min(1).default("admin"),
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
