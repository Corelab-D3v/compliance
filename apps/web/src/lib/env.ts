import "server-only";
import { z } from "zod";

// Só no servidor: a URL da API não vai para o bundle do navegador.
const envSchema = z.object({
  API_URL: z.url().default("http://localhost:3000"),
  ASSISTANT_URL: z.url().default("http://localhost:3002"),
  // Assina o repasse do IP do visitante ao assistente (x-client-ip só vale com ela)
  INTERNAL_API_KEY: z.string().min(32).optional(),
  FIREBASE_WEB_API_KEY: z.string().optional(),
  FIREBASE_WEB_AUTH_DOMAIN: z.string().optional(),
  FIREBASE_WEB_PROJECT_ID: z.string().optional(),
  FIREBASE_WEB_APP_ID: z.string().optional(),
});

export const env = envSchema.parse(process.env);
