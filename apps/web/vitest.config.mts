import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    environment: "node",
    setupFiles: ["./vitest.setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
    // lib/env.ts valida no import; os testes trocam o fetch, nada sai para a rede
    env: {
      API_URL: "http://api.test",
      ASSISTANT_URL: "http://assistant.test",
      INTERNAL_API_KEY: "test-internal-key-0123456789abcdef",
    },
  },
});
