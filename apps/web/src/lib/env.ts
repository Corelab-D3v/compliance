import "server-only";
import { z } from "zod";

// Só no servidor: a URL da API não vai para o bundle do navegador.
const envSchema = z.object({
  API_URL: z.url().default("http://localhost:3000"),
  ASSISTANT_URL: z.url().default("http://localhost:3002"),
});

export const env = envSchema.parse(process.env);
